<?php

namespace App\Http\Controllers\Api\Billing;

use App\Http\Controllers\Api\ApiController;
use App\Models\Company;
use App\Models\Contact;
use App\Models\CreditNote;
use App\Models\Invoice;
use App\Models\InvoiceActivity;
use App\Models\InvoiceLine;
use App\Models\InvoicePayment;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Workspace invoicing (adapted from services/billing-service — see the
 * billing migration for what changed and why).
 *
 * Lifecycle: DRAFT (editable, deletable, no number) → issue → OPEN →
 * PAID when payments + credit notes cover the total (and back to OPEN if a
 * refund or credit-note void reopens a balance) · OPEN → UNCOLLECTIBLE
 * (written off, still payable) · OPEN/UNCOLLECTIBLE → VOID (terminal, only
 * with no unrefunded payments). Totals are re-summed from rows on every
 * change, inside a row lock, never adjusted incrementally.
 */
class InvoiceController extends ApiController
{
    private const SORTABLE = [
        'number' => 'number', 'issueDate' => 'issue_date', 'dueDate' => 'due_date', 'totalCents' => 'total_cents',
        'status' => 'status', 'billToName' => 'bill_to_name', 'createdAt' => 'created_at',
    ];

    private const NET_DAYS = 30;

    // ── Reads ──────────────────────────────────────────────────────────────

    public function index(Request $request): JsonResponse
    {
        $query = Invoice::query();
        $status = strtolower((string) $request->query('status'));
        if ($status === 'overdue') {
            $query->where('status', 'OPEN')->whereDate('due_date', '<', today());
        } elseif (in_array(strtoupper($status), Invoice::STATUSES, true)) {
            $query->where('status', strtoupper($status));
        }
        foreach (['companyId' => 'company_id', 'dealId' => 'deal_id', 'projectId' => 'project_id'] as $param => $column) {
            if ($value = $request->query($param)) {
                $query->where($column, $value);
            }
        }
        $this->applySearch($query, $request->query('search'), ['number', 'bill_to_name', 'bill_to_email']);
        Pagination::applySort($query, $request->query('sort') ?: '-createdAt', self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Receivables per currency — amounts in different currencies are never added together. */
    public function summary(): JsonResponse
    {
        $open = Invoice::query()
            ->whereIn('status', Invoice::COLLECTIBLE)
            ->selectRaw('currency, status, COUNT(*) as n, SUM(total_cents - paid_cents - credited_cents) as balance,
                SUM(CASE WHEN status = ? AND due_date < ? THEN total_cents - paid_cents - credited_cents ELSE 0 END) as overdue,
                SUM(CASE WHEN status = ? AND due_date < ? THEN 1 ELSE 0 END) as overdue_n', ['OPEN', today()->toDateString(), 'OPEN', today()->toDateString()])
            ->groupBy('currency', 'status')
            ->get();
        $received = InvoicePayment::query()
            ->join('invoices', 'invoices.id', '=', 'invoice_payments.invoice_id')
            ->where('invoice_payments.status', 'SUCCEEDED')
            ->whereDate('invoice_payments.paid_on', '>=', today()->subDays(30))
            ->selectRaw('invoices.currency as currency, SUM(invoice_payments.amount_cents) as amount')
            ->groupBy('invoices.currency')
            ->pluck('amount', 'currency');

        $currencies = $open->pluck('currency')->merge($received->keys())->unique()->sort()->values();

        return ApiResponse::ok([
            'drafts' => Invoice::where('status', 'DRAFT')->count(),
            'byCurrency' => $currencies->map(function ($currency) use ($open, $received) {
                $rows = $open->where('currency', $currency);
                $openRows = $rows->where('status', 'OPEN');

                return [
                    'currency' => $currency,
                    'outstandingCents' => (int) $openRows->sum('balance'),
                    'openCount' => (int) $openRows->sum('n'),
                    'overdueCents' => (int) $rows->sum('overdue'),
                    'overdueCount' => (int) $rows->sum('overdue_n'),
                    'writtenOffCents' => (int) $rows->where('status', 'UNCOLLECTIBLE')->sum('balance'),
                    'receivedLast30DaysCents' => (int) ($received[$currency] ?? 0),
                ];
            })->values(),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        return ApiResponse::ok($this->presentFull(Invoice::findOrFail($id)));
    }

    // ── Drafts ─────────────────────────────────────────────────────────────

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->draftRules(partial: false));

        $invoice = DB::transaction(function () use ($data, $request) {
            $invoice = new Invoice(['created_by' => $request->user()->id]);
            $this->fillDraft($invoice, $data, creating: true);
            $invoice->save();
            $this->replaceLines($invoice, $data['lines'] ?? []);
            $this->recalculate($invoice, $data);
            $this->log($invoice, 'created', null);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.invoice', $invoice->id, 'CREATE', ['totalCents' => $invoice->total_cents]);

        return ApiResponse::created($this->presentFull($invoice), 'Draft invoice created');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $invoice = Invoice::findOrFail($id);
        $this->assertNotStale($invoice, $request);
        $this->assertDraft($invoice, 'edited');
        $data = $request->validate($this->draftRules(partial: true));

        DB::transaction(function () use ($invoice, $data) {
            $this->fillDraft($invoice, $data, creating: false);
            if (array_key_exists('lines', $data)) {
                $this->replaceLines($invoice, $data['lines']);
            }
            $this->recalculate($invoice, $data);
        });
        $this->audit->record('billing', 'billing.invoice', $invoice->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok($this->presentFull($invoice->refresh()), 'Draft saved');
    }

    public function destroy(string $id): JsonResponse
    {
        $invoice = Invoice::findOrFail($id);
        $this->assertDraft($invoice, 'deleted (void it instead)');
        $invoice->delete();
        $this->audit->record('billing', 'billing.invoice', $id, 'DELETE');

        return ApiResponse::ok(null, 'Draft deleted');
    }

    /** A new draft with the same customer, lines, tax and terms. */
    public function duplicate(Request $request, string $id): JsonResponse
    {
        $source = Invoice::with('lines')->findOrFail($id);
        $copy = DB::transaction(function () use ($source, $request) {
            $copy = $source->replicate([
                'number', 'status', 'issue_date', 'due_date', 'issued_at', 'paid_at', 'voided_at', 'void_reason',
                'paid_cents', 'credited_cents', 'created_at', 'updated_at',
            ]);
            $copy->forceFill(['status' => 'DRAFT', 'paid_cents' => 0, 'credited_cents' => 0, 'created_by' => $request->user()->id]);
            $copy->save();
            foreach ($source->lines as $line) {
                $copy->lines()->create($line->only(['position', 'description', 'quantity_centi', 'unit_cents', 'amount_cents']));
            }
            $copy->recalculate();
            $copy->save();
            $this->log($copy, 'created', 'Copied from '.($source->number ?? 'a draft'));

            return $copy;
        });
        $this->audit->record('billing', 'billing.invoice', $copy->id, 'CREATE', ['duplicateOf' => $source->id]);

        return ApiResponse::created($this->presentFull($copy), 'Draft copy created');
    }

    // ── Lifecycle ──────────────────────────────────────────────────────────

    public function issue(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'issueDate' => ['nullable', 'date_format:Y-m-d'],
            'dueDate' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $invoice = DB::transaction(function () use ($id, $data) {
            $invoice = Invoice::lockForUpdate()->findOrFail($id);
            $this->assertDraft($invoice, 'issued again');
            if (! $invoice->lines()->exists() || $invoice->total_cents === 0) {
                throw ValidationException::withMessages(['lines' => 'Add at least one line with a price before issuing.']);
            }
            $issue = Carbon::parse($data['issueDate'] ?? $invoice->issue_date ?? today());
            $due = Carbon::parse($data['dueDate'] ?? $invoice->due_date ?? $issue->copy()->addDays(self::NET_DAYS));
            if ($due->lt($issue)) {
                throw ValidationException::withMessages(['dueDate' => 'The due date cannot be before the issue date.']);
            }
            $invoice->forceFill([
                'number' => $this->nextNumber('INV', Invoice::class, $issue),
                'status' => 'OPEN',
                'issue_date' => $issue->toDateString(),
                'due_date' => $due->toDateString(),
                'issued_at' => now(),
            ])->save();
            $this->log($invoice, 'issued', $invoice->number);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.invoice', $invoice->id, 'ISSUE', ['number' => $invoice->number]);

        return ApiResponse::ok($this->presentFull($invoice), "Invoice {$invoice->number} issued");
    }

    public function void(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:500']]);

        $invoice = DB::transaction(function () use ($id, $data) {
            $invoice = Invoice::lockForUpdate()->findOrFail($id);
            if (! in_array($invoice->status, Invoice::COLLECTIBLE, true)) {
                throw new ConflictHttpException($invoice->status === 'DRAFT'
                    ? 'A draft has nothing to void: delete it instead.'
                    : 'Only an open or written-off invoice can be voided.');
            }
            if ($invoice->paid_cents > 0) {
                throw new ConflictHttpException('Refund the payments on this invoice before voiding it.');
            }
            $invoice->forceFill(['status' => 'VOID', 'voided_at' => now(), 'void_reason' => $data['reason']])->save();
            $this->log($invoice, 'voided', $data['reason']);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.invoice', $invoice->id, 'VOID');

        return ApiResponse::ok($this->presentFull($invoice), 'Invoice voided');
    }

    /** Write off: stops it counting as outstanding, but a late payment is still accepted. */
    public function uncollectible(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:500']]);

        $invoice = DB::transaction(function () use ($id, $data) {
            $invoice = Invoice::lockForUpdate()->findOrFail($id);
            if ($invoice->status !== 'OPEN') {
                throw new ConflictHttpException('Only an open invoice can be written off.');
            }
            $invoice->forceFill(['status' => 'UNCOLLECTIBLE'])->save();
            $this->log($invoice, 'uncollectible', $data['reason'] ?? null);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.invoice', $invoice->id, 'UNCOLLECTIBLE');

        return ApiResponse::ok($this->presentFull($invoice), 'Invoice written off');
    }

    // ── Money ──────────────────────────────────────────────────────────────

    public function recordPayment(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'amountCents' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::in(array_map('strtolower', InvoicePayment::METHODS))],
            'paidOn' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'reference' => ['nullable', 'string', 'max:120'],
        ]);
        $user = $request->user();

        [$invoice, $payment] = DB::transaction(function () use ($id, $data, $user) {
            $invoice = Invoice::lockForUpdate()->findOrFail($id);
            $this->assertCollectible($invoice, 'take a payment');
            $this->assertWithinBalance($invoice, $data['amountCents'], 'amountCents');
            $payment = $invoice->payments()->create([
                'amount_cents' => $data['amountCents'],
                'method' => strtoupper($data['method']),
                'paid_on' => $data['paidOn'],
                'reference' => $data['reference'] ?? null,
                'recorded_by' => $user->id,
                'recorded_by_name' => $user->name,
            ]);
            $this->log($invoice, 'payment', self::money($payment->amount_cents, $invoice->currency).' by '.($payment->method === 'UPI' ? 'UPI' : strtolower(str_replace('_', ' ', $payment->method))));
            $this->settle($invoice);

            return [$invoice, $payment];
        });
        $this->audit->record('billing', 'billing.payment', $payment->id, 'CREATE', ['invoiceId' => $invoice->id, 'amountCents' => $payment->amount_cents]);

        return ApiResponse::created($this->presentFull($invoice), 'Payment recorded');
    }

    public function refundPayment(Request $request, string $paymentId): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:500']]);

        $invoice = DB::transaction(function () use ($paymentId, $data) {
            $payment = InvoicePayment::findOrFail($paymentId);
            $invoice = Invoice::lockForUpdate()->findOrFail($payment->invoice_id);
            $payment = InvoicePayment::lockForUpdate()->findOrFail($paymentId);
            if ($payment->status !== 'SUCCEEDED') {
                throw new ConflictHttpException('This payment has already been refunded.');
            }
            $payment->forceFill(['status' => 'REFUNDED', 'refunded_at' => now(), 'refund_reason' => $data['reason']])->save();
            $this->log($invoice, 'refund', self::money($payment->amount_cents, $invoice->currency).': '.$data['reason']);
            $this->settle($invoice);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.payment', $paymentId, 'REFUND');

        return ApiResponse::ok($this->presentFull($invoice), 'Payment refunded');
    }

    public function addCreditNote(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'amountCents' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);
        $user = $request->user();

        [$invoice, $note] = DB::transaction(function () use ($id, $data, $user) {
            $invoice = Invoice::lockForUpdate()->findOrFail($id);
            $this->assertCollectible($invoice, 'be credited');
            $this->assertWithinBalance($invoice, $data['amountCents'], 'amountCents');
            $note = $invoice->creditNotes()->create([
                'number' => $this->nextNumber('CN', CreditNote::class, today()),
                'amount_cents' => $data['amountCents'],
                'reason' => $data['reason'],
                'created_by' => $user->id,
                'created_by_name' => $user->name,
            ]);
            $this->log($invoice, 'credit', "{$note->number} ".self::money($note->amount_cents, $invoice->currency).': '.$data['reason']);
            $this->settle($invoice);

            return [$invoice, $note];
        });
        $this->audit->record('billing', 'billing.credit_note', $note->id, 'CREATE', ['invoiceId' => $invoice->id, 'amountCents' => $note->amount_cents]);

        return ApiResponse::created($this->presentFull($invoice), "Credit note {$note->number} applied");
    }

    public function voidCreditNote(string $creditNoteId): JsonResponse
    {
        $invoice = DB::transaction(function () use ($creditNoteId) {
            $note = CreditNote::findOrFail($creditNoteId);
            $invoice = Invoice::lockForUpdate()->findOrFail($note->invoice_id);
            $note = CreditNote::lockForUpdate()->findOrFail($creditNoteId);
            if ($note->status !== 'APPLIED') {
                throw new ConflictHttpException('This credit note is already void.');
            }
            if ($invoice->status === 'VOID') {
                throw new ConflictHttpException('The invoice is void; its credit notes no longer matter.');
            }
            $note->forceFill(['status' => 'VOID', 'voided_at' => now()])->save();
            $this->log($invoice, 'credit_void', $note->number);
            $this->settle($invoice);

            return $invoice;
        });
        $this->audit->record('billing', 'billing.credit_note', $creditNoteId, 'VOID');

        return ApiResponse::ok($this->presentFull($invoice), 'Credit note voided');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /**
     * A discount typed larger than the lines is an error, not silently clamped;
     * one left over after lines were removed is clamped by the model.
     *
     * @param  array<string, mixed>  $data
     */
    private function recalculate(Invoice $invoice, array $data): void
    {
        $invoice->recalculate();
        if (($data['discountCents'] ?? 0) > $invoice->subtotal_cents) {
            throw ValidationException::withMessages(['discountCents' => 'The discount is larger than the line total.']);
        }
        $invoice->save();
    }

    /** Re-sum money from rows, then move between OPEN and PAID as the balance says. */
    private function settle(Invoice $invoice): void
    {
        $invoice->resettle();
        $balance = $invoice->balanceCents();
        if ($balance === 0 && in_array($invoice->status, Invoice::COLLECTIBLE, true)) {
            $invoice->forceFill(['status' => 'PAID', 'paid_at' => now()]);
            $this->log($invoice, 'paid', null);
        } elseif ($balance > 0 && $invoice->status === 'PAID') {
            $invoice->forceFill(['status' => 'OPEN', 'paid_at' => null]);
            $this->log($invoice, 'reopened', self::money($balance, $invoice->currency).' due again');
        }
        $invoice->save();
    }

    private function assertDraft(Invoice $invoice, string $verb): void
    {
        if ($invoice->status !== 'DRAFT') {
            throw new ConflictHttpException("Invoice {$invoice->number} has been issued and cannot be {$verb}.");
        }
    }

    private function assertCollectible(Invoice $invoice, string $verb): void
    {
        if (! in_array($invoice->status, Invoice::COLLECTIBLE, true)) {
            throw new ConflictHttpException(match ($invoice->status) {
                'DRAFT' => "Issue the invoice before it can {$verb}.",
                'PAID' => 'This invoice is already paid in full.',
                default => "A void invoice cannot {$verb}.",
            });
        }
    }

    private function assertWithinBalance(Invoice $invoice, int $amount, string $field): void
    {
        $balance = $invoice->balanceCents();
        if ($amount > $balance) {
            throw ValidationException::withMessages([$field => 'That is more than the '.self::money($balance, $invoice->currency).' still due.']);
        }
    }

    /** INV-2026-0001 / CN-2026-0001, per workspace and year, allocated under lock. */
    private function nextNumber(string $prefix, string $model, Carbon $date): string
    {
        $stem = "{$prefix}-{$date->year}-";
        $last = $model::query()->where('number', 'like', $stem.'%')->lockForUpdate()
            ->orderByRaw('LENGTH(number) DESC')->orderByDesc('number')->value('number');
        $next = $last ? ((int) substr($last, strlen($stem))) + 1 : 1;

        return $stem.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }

    /** @param array<string, mixed> $data */
    private function fillDraft(Invoice $invoice, array $data, bool $creating): void
    {
        $companyChanged = array_key_exists('companyId', $data) && $data['companyId'] !== $invoice->company_id;
        $contactChanged = array_key_exists('contactId', $data) && $data['contactId'] !== $invoice->contact_id;
        $map = [
            'companyId' => 'company_id', 'contactId' => 'contact_id', 'dealId' => 'deal_id', 'projectId' => 'project_id',
            'billToName' => 'bill_to_name', 'billToEmail' => 'bill_to_email', 'billToAddress' => 'bill_to_address',
            'taxRateBp' => 'tax_rate_bp', 'taxLabel' => 'tax_label', 'discountCents' => 'discount_cents',
            'issueDate' => 'issue_date', 'dueDate' => 'due_date', 'notes' => 'notes', 'terms' => 'terms',
        ];
        foreach ($map as $key => $column) {
            if (array_key_exists($key, $data)) {
                $invoice->{$column} = $data[$key] ?? ($column === 'tax_rate_bp' || $column === 'discount_cents' ? 0 : null);
            }
        }
        if (array_key_exists('currency', $data) && $data['currency']) {
            $invoice->currency = strtoupper($data['currency']);
        }

        // Bill-to defaults from the company / contact unless typed explicitly.
        // A cleared bill-to name falls back to the company's (the column is required).
        $nameCleared = array_key_exists('billToName', $data) && blank($data['billToName']);
        if ($creating || $companyChanged || $nameCleared) {
            $company = Company::findOrFail($invoice->company_id);
            if (empty($data['billToName'])) {
                $invoice->bill_to_name = $company->name;
            }
            if ($creating && empty($data['currency']) && $company->currency) {
                $invoice->currency = $company->currency;
            }
        }
        if ($contactChanged && $invoice->contact_id && ! array_key_exists('billToEmail', $data)) {
            $invoice->bill_to_email = Contact::find($invoice->contact_id)?->email;
        }
        if ($invoice->issue_date && $invoice->due_date && $invoice->due_date->lt($invoice->issue_date)) {
            throw ValidationException::withMessages(['dueDate' => 'The due date cannot be before the issue date.']);
        }
    }

    /** @param list<array{description: string, quantity: string|int|float, unitCents: int}> $lines */
    private function replaceLines(Invoice $invoice, array $lines): void
    {
        $invoice->lines()->delete();
        foreach (array_values($lines) as $i => $line) {
            $quantity = self::centi((string) $line['quantity']);
            $invoice->lines()->create([
                'position' => $i + 1,
                'description' => trim($line['description']),
                'quantity_centi' => $quantity,
                'unit_cents' => (int) $line['unitCents'],
                'amount_cents' => InvoiceLine::amount($quantity, (int) $line['unitCents']),
            ]);
        }
    }

    /** "1.5" → 150, "2" → 200. Parsed as text so no float touches the amount. */
    private static function centi(string $quantity): int
    {
        [$whole, $fraction] = array_pad(explode('.', $quantity, 2), 2, '');

        return (int) $whole * 100 + (int) str_pad(substr($fraction, 0, 2), 2, '0');
    }

    /** @return array<string, mixed> */
    private function draftRules(bool $partial): array
    {
        $sometimes = $partial ? ['sometimes'] : [];

        return [
            'companyId' => [...$sometimes, 'required', 'uuid', $this->inTenant('companies')],
            'contactId' => ['sometimes', 'nullable', 'uuid', $this->inTenant('contacts')],
            'dealId' => ['sometimes', 'nullable', 'uuid', $this->inTenant('deals')],
            'projectId' => ['sometimes', 'nullable', 'uuid', $this->inTenant('projects')],
            'billToName' => ['sometimes', 'nullable', 'string', 'max:200'],
            'billToEmail' => ['sometimes', 'nullable', 'email', 'max:200'],
            'billToAddress' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'currency' => ['sometimes', 'nullable', 'string', 'size:3', 'alpha'],
            'taxRateBp' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:10000'],
            'taxLabel' => ['sometimes', 'nullable', 'string', 'max:40'],
            'discountCents' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'issueDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'dueDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'terms' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'lines' => [...$sometimes, 'array', 'max:100'],
            'lines.*.description' => ['required', 'string', 'min:1', 'max:500'],
            // At most two decimals, read as text: 1.5 hours, 3 licences, 0.25 days.
            'lines.*.quantity' => ['required', 'regex:/^\d{1,6}(\.\d{1,2})?$/', 'not_regex:/^0+(\.0+)?$/'],
            'lines.*.unitCents' => ['required', 'integer', 'min:0', 'max:100000000000'],
        ];
    }

    private function log(Invoice $invoice, string $action, ?string $detail): void
    {
        InvoiceActivity::create([
            'invoice_id' => $invoice->id,
            'action' => $action,
            'detail' => $detail !== null ? mb_substr($detail, 0, 300) : null,
            'actor_id' => request()->user()?->id,
            'actor_name' => request()->user()?->name,
        ]);
    }

    /** For activity text only; the API always returns integer cents. */
    private static function money(int $cents, string $currency): string
    {
        return $currency.' '.number_format(intdiv($cents, 100)).'.'.str_pad((string) ($cents % 100), 2, '0', STR_PAD_LEFT);
    }

    /** @return array<string, mixed> */
    public static function present(Invoice $i): array
    {
        return [
            'id' => $i->id,
            'number' => $i->number,
            'status' => strtolower($i->status),
            'overdue' => $i->isOverdue(),
            'companyId' => $i->company_id,
            'contactId' => $i->contact_id,
            'dealId' => $i->deal_id,
            'projectId' => $i->project_id,
            'billToName' => $i->bill_to_name,
            'billToEmail' => $i->bill_to_email,
            'currency' => $i->currency,
            'subtotalCents' => $i->subtotal_cents,
            'discountCents' => $i->discount_cents,
            'taxRateBp' => $i->tax_rate_bp,
            'taxLabel' => $i->tax_label,
            'taxCents' => $i->tax_cents,
            'totalCents' => $i->total_cents,
            'paidCents' => $i->paid_cents,
            'creditedCents' => $i->credited_cents,
            'balanceCents' => $i->balanceCents(),
            'issueDate' => self::date($i->issue_date),
            'dueDate' => self::date($i->due_date),
            'paidAt' => $i->paid_at?->toIso8601String(),
            'createdAt' => $i->created_at?->toIso8601String(),
            'updatedAt' => $i->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentFull(Invoice $i): array
    {
        $i->load(['lines', 'payments', 'creditNotes', 'company', 'activity' => fn ($q) => $q->latest('created_at')->latest('id')]);

        return self::present($i) + [
            'companyName' => $i->company?->name,
            'billToAddress' => $i->bill_to_address,
            'notes' => $i->notes,
            'terms' => $i->terms,
            'voidReason' => $i->void_reason,
            'lines' => $i->lines->map(fn (InvoiceLine $l) => [
                'id' => $l->id,
                'description' => $l->description,
                // Text, so 1.5 never turns into 1.4999…
                'quantity' => rtrim(rtrim(intdiv($l->quantity_centi, 100).'.'.str_pad((string) ($l->quantity_centi % 100), 2, '0', STR_PAD_LEFT), '0'), '.'),
                'unitCents' => $l->unit_cents,
                'amountCents' => $l->amount_cents,
            ])->values(),
            'payments' => $i->payments->map(fn (InvoicePayment $p) => [
                'id' => $p->id,
                'amountCents' => $p->amount_cents,
                'method' => strtolower($p->method),
                'reference' => $p->reference,
                'paidOn' => self::date($p->paid_on),
                'status' => strtolower($p->status),
                'refundReason' => $p->refund_reason,
                'recordedByName' => $p->recorded_by_name,
            ])->values(),
            'creditNotes' => $i->creditNotes->map(fn (CreditNote $c) => [
                'id' => $c->id,
                'number' => $c->number,
                'amountCents' => $c->amount_cents,
                'reason' => $c->reason,
                'status' => strtolower($c->status),
                'createdByName' => $c->created_by_name,
                'createdAt' => $c->created_at?->toIso8601String(),
            ])->values(),
            'activity' => $i->activity->map(fn (InvoiceActivity $a) => [
                'id' => $a->id,
                'action' => $a->action,
                'detail' => $a->detail,
                'actorName' => $a->actor_name,
                'createdAt' => $a->created_at?->toIso8601String(),
            ])->values(),
        ];
    }
}
