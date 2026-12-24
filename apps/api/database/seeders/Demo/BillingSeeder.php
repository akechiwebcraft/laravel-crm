<?php

namespace Database\Seeders\Demo;

use App\Models\CreditNote;
use App\Models\Invoice;
use App\Models\InvoiceActivity;
use App\Models\InvoiceLine;
use App\Models\InvoicePayment;
use Illuminate\Database\Seeder;

/** Invoices in every state, with lines, payments and a credit note. */
class BillingSeeder extends Seeder
{
    /** company, deal, project, issued (days ago, null = draft), due after (days), state, lines[description, quantity, unit cents] */
    private const INVOICES = [
        ['northwind', 'storefront', 'storefront', 85, 30, 'paid', [['Storefront redesign: design phase', 1, 16_000_00]]],
        ['bluepeak', 'fleet', 'fleet', 52, 30, 'overdue', [['Fleet portal: first milestone', 1, 24_000_00], ['Workshop days', 2, 900_00]]],
        ['northwind', 'storefront', 'storefront', 38, 45, 'part-paid', [['Storefront redesign: build phase', 1, 20_000_00]]],
        ['orbit', null, null, 30, 14, 'void', [['Video hosting', 3, 150_00]]],
        ['sunrise', 'booking', 'booking', 12, 30, 'credited', [['Booking system: discovery', 1, 6_000_00], ['Clinic visits', 5, 200_00]]],
        ['northwind', 'support', null, null, 30, 'draft', [['Annual support plan', 12, 1_500_00]]],
    ];

    private const TAX_BP = 1800;

    public function run(DemoWorld $world): void
    {
        $owner = $world->users['owner'];
        $numbers = [];
        foreach (self::INVOICES as [$companyKey, $deal, $project, $age, $net, $state, $lines]) {
            $company = $world->companies[$companyKey];
            $contact = $world->contacts[$companyKey];
            $subtotal = array_sum(array_map(fn ($l) => $l[1] * $l[2], $lines));
            $tax = intdiv($subtotal * self::TAX_BP, 10_000);
            $total = $subtotal + $tax;
            $issued = $age === null ? null : $world->day(-$age);
            $number = null;
            if ($issued) {
                $numbers[$issued->year] = ($numbers[$issued->year] ?? 0) + 1;
                $number = sprintf('INV-%d-%04d', $issued->year, $numbers[$issued->year]);
            }
            $paid = match ($state) {
                'paid' => $total,
                'part-paid' => intdiv($total, 2),
                default => 0,
            };
            $credited = $state === 'credited' ? 500_00 : 0;
            $createdAt = $issued ? $issued->setTime(9, 0) : $world->at(-1, 15);

            $invoice = Invoice::create([
                'number' => $number, 'status' => ['paid' => 'PAID', 'void' => 'VOID', 'draft' => 'DRAFT'][$state] ?? 'OPEN',
                'company_id' => $company->id, 'contact_id' => $contact->id, 'deal_id' => $deal ? $world->deals[$deal]->id : null,
                'project_id' => $project ? $world->projects[$project]->id : null, 'bill_to_name' => $company->name, 'bill_to_email' => $contact->email,
                'bill_to_address' => "{$company->location}, India", 'currency' => 'USD', 'tax_rate_bp' => self::TAX_BP, 'tax_label' => 'GST',
                'subtotal_cents' => $subtotal, 'tax_cents' => $tax, 'total_cents' => $total, 'paid_cents' => $paid, 'credited_cents' => $credited,
                'issue_date' => $issued, 'due_date' => ($issued ?? $world->today)->addDays($net), 'issued_at' => $issued?->setTime(10, 0),
                'paid_at' => $state === 'paid' ? $issued->addDays(20)->setTime(12, 0) : null,
                'voided_at' => $state === 'void' ? $issued->addDay()->setTime(12, 0) : null, 'void_reason' => $state === 'void' ? 'Billed to the wrong company' : null,
                'terms' => 'Payment by bank transfer.', 'created_by' => $owner->id, 'created_at' => $createdAt,
            ]);
            foreach ($lines as $i => [$description, $quantity, $unit]) {
                InvoiceLine::create([
                    'invoice_id' => $invoice->id, 'position' => $i + 1, 'description' => $description,
                    'quantity_centi' => $quantity * 100, 'unit_cents' => $unit, 'amount_cents' => $quantity * $unit,
                ]);
            }

            $money = fn (int $cents) => number_format($cents / 100, 2).' USD';
            $log = fn (string $action, ?string $detail, $at) => InvoiceActivity::create([
                'invoice_id' => $invoice->id, 'action' => $action, 'detail' => $detail, 'actor_id' => $owner->id, 'actor_name' => $owner->name, 'created_at' => $at,
            ]);
            $log('created', null, $createdAt);
            if ($issued) {
                $log('issued', $number, $issued->setTime(10, 0));
            }
            if ($paid > 0) {
                $paidOn = $issued->addDays(20);
                InvoicePayment::create([
                    'invoice_id' => $invoice->id, 'amount_cents' => $paid, 'method' => 'BANK_TRANSFER', 'reference' => 'Sample transfer', 'paid_on' => $paidOn,
                    'recorded_by' => $owner->id, 'recorded_by_name' => $owner->name, 'created_at' => $paidOn->setTime(12, 0),
                ]);
                $log('payment', $money($paid).' by bank transfer', $paidOn->setTime(12, 0));
                if ($state === 'paid') {
                    $log('paid', null, $paidOn->setTime(12, 0));
                }
            }
            if ($credited > 0) {
                $note = CreditNote::create([
                    'number' => sprintf('CN-%d-0001', $world->day(-4)->year), 'invoice_id' => $invoice->id, 'amount_cents' => $credited,
                    'reason' => 'One clinic visit was cancelled', 'created_by' => $owner->id, 'created_by_name' => $owner->name, 'created_at' => $world->at(-4),
                ]);
                $log('credit', "{$note->number} {$money($credited)}: {$note->reason}", $world->at(-4));
            }
            if ($state === 'void') {
                $log('voided', $invoice->void_reason, $invoice->voided_at);
            }
        }
    }
}
