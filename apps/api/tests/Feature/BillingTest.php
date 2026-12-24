<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class BillingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-15 10:00:00');
    }

    private function company(string $name = 'Initech', ?string $currency = null): string
    {
        return $this->postJson('/api/v1/crm/companies', array_filter(['name' => $name, 'currency' => $currency, 'annualRevenueCents' => $currency ? 100 : null]))
            ->assertCreated()->json('data.id');
    }

    private function draft(array $data): TestResponse
    {
        return $this->postJson('/api/v1/billing/invoices', $data);
    }

    /** 10 h × 150.00 + 1.5 h × 99.99 − 50.00 discount, 18 % tax. */
    private function standardDraft(string $companyId): string
    {
        return $this->draft([
            'companyId' => $companyId,
            'currency' => 'inr',
            'taxRateBp' => 1800,
            'taxLabel' => 'GST',
            'discountCents' => 5000,
            'lines' => [
                ['description' => 'Design', 'quantity' => '10', 'unitCents' => 15000],
                ['description' => 'Support', 'quantity' => '1.5', 'unitCents' => 9999],
            ],
        ])->assertCreated()->json('data.id');
    }

    public function test_draft_totals_use_integer_cents_and_bill_to_snapshot(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $company = $this->company('Initech', 'EUR');

        $id = $this->standardDraft($company);
        $this->getJson("/api/v1/billing/invoices/{$id}")->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.number', null)
            ->assertJsonPath('data.billToName', 'Initech')
            ->assertJsonPath('data.currency', 'INR')
            ->assertJsonPath('data.lines.1.quantity', '1.5')
            ->assertJsonPath('data.lines.1.amountCents', 14999) // 149.985 rounds half-up
            ->assertJsonPath('data.subtotalCents', 164999)
            ->assertJsonPath('data.taxCents', 28800)           // 18 % of 159999 = 28799.82
            ->assertJsonPath('data.totalCents', 188799)
            ->assertJsonPath('data.balanceCents', 188799);

        // Currency defaults to the company's when not given.
        $this->draft(['companyId' => $company])->assertJsonPath('data.currency', 'EUR');

        // Bad input: float-looking quantities, zero quantity, discount above the lines.
        $this->draft(['companyId' => $company, 'lines' => [['description' => 'x', 'quantity' => '1.234', 'unitCents' => 1]]])->assertStatus(422);
        $this->draft(['companyId' => $company, 'lines' => [['description' => 'x', 'quantity' => '0', 'unitCents' => 1]]])->assertStatus(422);
        $this->draft(['companyId' => $company, 'discountCents' => 2, 'lines' => [['description' => 'x', 'quantity' => '1', 'unitCents' => 1]]])
            ->assertStatus(422)->assertJsonPath('errors.0.field', 'discountCents');

        // Draft edits replace the lines; renaming the company later does not change an issued invoice.
        $this->patchJson("/api/v1/billing/invoices/{$id}", ['lines' => [['description' => 'Flat fee', 'quantity' => '1', 'unitCents' => 100000]], 'discountCents' => 0])
            ->assertOk()->assertJsonPath('data.totalCents', 118000)->assertJsonCount(1, 'data.lines');
        // A typed bill-to name wins; clearing it falls back to the company name.
        $this->patchJson("/api/v1/billing/invoices/{$id}", ['billToName' => 'Initech Ltd, Accounts'])->assertJsonPath('data.billToName', 'Initech Ltd, Accounts');
        $this->patchJson("/api/v1/billing/invoices/{$id}", ['billToName' => null, 'projectId' => null])->assertOk()->assertJsonPath('data.billToName', 'Initech');
        $this->postJson("/api/v1/billing/invoices/{$id}/issue")->assertOk();
        $this->patchJson("/api/v1/crm/companies/{$company}", ['name' => 'Initrode'])->assertOk();
        $this->getJson("/api/v1/billing/invoices/{$id}")->assertJsonPath('data.billToName', 'Initech')->assertJsonPath('data.companyName', 'Initrode');
    }

    public function test_issue_numbers_lock_the_draft_and_set_net_30(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $company = $this->company();

        $empty = $this->draft(['companyId' => $company])->json('data.id');
        $this->postJson("/api/v1/billing/invoices/{$empty}/issue")->assertStatus(422);

        $a = $this->standardDraft($company);
        $b = $this->standardDraft($company);
        $this->postJson("/api/v1/billing/invoices/{$b}/issue")->assertOk()
            ->assertJsonPath('data.number', 'INV-2026-0001')
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.issueDate', '2026-12-15')
            ->assertJsonPath('data.dueDate', '2027-01-14');
        $this->postJson("/api/v1/billing/invoices/{$a}/issue", ['issueDate' => '2026-12-10', 'dueDate' => '2026-12-01'])->assertStatus(422);
        $this->postJson("/api/v1/billing/invoices/{$a}/issue", ['dueDate' => '2026-12-20'])->assertJsonPath('data.number', 'INV-2026-0002');

        // Issued invoices are no longer drafts.
        $this->patchJson("/api/v1/billing/invoices/{$b}", ['notes' => 'x'])->assertStatus(409);
        $this->deleteJson("/api/v1/billing/invoices/{$b}")->assertStatus(409);
        $this->postJson("/api/v1/billing/invoices/{$b}/issue")->assertStatus(409);
        // Deleting a draft leaves no gap: numbers are only given at issue.
        $this->deleteJson("/api/v1/billing/invoices/{$empty}")->assertOk();

        // Overdue is derived from the due date.
        $this->travelTo('2026-12-21 09:00:00');
        $this->getJson('/api/v1/billing/invoices?status=overdue')->assertJsonCount(1, 'data')->assertJsonPath('data.0.number', 'INV-2026-0002');
        $this->getJson('/api/v1/billing/summary')
            ->assertJsonPath('data.byCurrency.0.currency', 'INR')
            ->assertJsonPath('data.byCurrency.0.outstandingCents', 2 * 188799)
            ->assertJsonPath('data.byCurrency.0.overdueCents', 188799)
            ->assertJsonPath('data.byCurrency.0.overdueCount', 1);

        // Numbering is per workspace.
        $other = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($other), $other);
        $this->getJson("/api/v1/billing/invoices/{$a}")->assertNotFound();
        $id = $this->standardDraft($this->company());
        $this->postJson("/api/v1/billing/invoices/{$id}/issue")->assertJsonPath('data.number', 'INV-2026-0001');
    }

    public function test_payments_credits_and_refunds_drive_the_status(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $id = $this->standardDraft($this->company());

        $this->postJson("/api/v1/billing/invoices/{$id}/payments", ['amountCents' => 100, 'method' => 'cash', 'paidOn' => '2026-12-15'])
            ->assertStatus(409); // still a draft
        $this->postJson("/api/v1/billing/invoices/{$id}/issue");

        $pay = fn (int $cents, string $on = '2026-12-15') => $this->postJson("/api/v1/billing/invoices/{$id}/payments", ['amountCents' => $cents, 'method' => 'bank_transfer', 'paidOn' => $on, 'reference' => 'UTR123']);
        $pay(100000)->assertCreated()->assertJsonPath('data.status', 'open')->assertJsonPath('data.balanceCents', 88799);
        $pay(88800)->assertStatus(422);                     // overpayment
        $pay(1, '2026-12-16')->assertStatus(422);           // future date

        $this->postJson("/api/v1/billing/invoices/{$id}/credit-notes", ['amountCents' => 799, 'reason' => 'Late delivery'])
            ->assertCreated()->assertJsonPath('data.creditNotes.0.number', 'CN-2026-0001')->assertJsonPath('data.balanceCents', 88000);
        $paid = $pay(88000)->assertJsonPath('data.status', 'paid')->assertJsonPath('data.balanceCents', 0)->json('data');
        $this->assertNotNull($paid['paidAt']);
        $pay(1)->assertStatus(409);

        // Refunding a payment reopens the balance.
        $paymentId = $paid['payments'][0]['id'];
        $this->postJson("/api/v1/billing/payments/{$paymentId}/refund", ['reason' => 'Duplicate transfer'])
            ->assertOk()->assertJsonPath('data.status', 'open')->assertJsonPath('data.paidCents', 88000)->assertJsonPath('data.balanceCents', 100000);
        $this->postJson("/api/v1/billing/payments/{$paymentId}/refund", ['reason' => 'again'])->assertStatus(409);

        // Voiding the credit note adds its amount back.
        $creditId = $paid['creditNotes'][0]['id'];
        $this->postJson("/api/v1/billing/credit-notes/{$creditId}/void")->assertOk()->assertJsonPath('data.balanceCents', 100799);

        // Cannot void with money still held; refund first.
        $this->postJson("/api/v1/billing/invoices/{$id}/void", ['reason' => 'Wrong customer'])->assertStatus(409);
        $remaining = collect($this->getJson("/api/v1/billing/invoices/{$id}")->json('data.payments'))->firstWhere('status', 'succeeded')['id'];
        $this->postJson("/api/v1/billing/payments/{$remaining}/refund", ['reason' => 'Wrong customer']);
        $this->postJson("/api/v1/billing/invoices/{$id}/void")->assertStatus(422); // reason required
        $this->postJson("/api/v1/billing/invoices/{$id}/void", ['reason' => 'Wrong customer'])->assertOk()->assertJsonPath('data.status', 'void');
        $pay(1)->assertStatus(409);

        $actions = collect($this->getJson("/api/v1/billing/invoices/{$id}")->json('data.activity'))->pluck('action')->reverse()->values()->all();
        $this->assertSame(['created', 'issued', 'payment', 'credit', 'payment', 'paid', 'refund', 'reopened', 'credit_void', 'refund', 'voided'], $actions);
        $this->assertDatabaseHas('audit_logs', ['entity' => 'billing.payment', 'action' => 'REFUND']);
    }

    public function test_write_off_still_accepts_late_payment_and_duplicate_makes_a_draft(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $id = $this->standardDraft($this->company());
        $this->postJson("/api/v1/billing/invoices/{$id}/issue");

        $this->postJson("/api/v1/billing/invoices/{$id}/uncollectible", ['reason' => 'Customer went quiet'])->assertOk()->assertJsonPath('data.status', 'uncollectible');
        $this->getJson('/api/v1/billing/summary')
            ->assertJsonPath('data.byCurrency.0.outstandingCents', 0)
            ->assertJsonPath('data.byCurrency.0.writtenOffCents', 188799);
        $this->postJson("/api/v1/billing/invoices/{$id}/payments", ['amountCents' => 188799, 'method' => 'upi', 'paidOn' => '2026-12-15'])
            ->assertJsonPath('data.status', 'paid');
        $this->getJson('/api/v1/billing/summary')->assertJsonPath('data.byCurrency.0.receivedLast30DaysCents', 188799);

        $copy = $this->postJson("/api/v1/billing/invoices/{$id}/duplicate")->assertCreated()
            ->assertJsonPath('data.status', 'draft')->assertJsonPath('data.number', null)
            ->assertJsonPath('data.paidCents', 0)->assertJsonPath('data.totalCents', 188799)->assertJsonCount(2, 'data.lines');
        $this->assertNotSame($id, $copy->json('data.id'));
    }

    public function test_members_read_but_cannot_move_money(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant);
        $member = $this->makeMember($tenant, 'member');
        $this->actingInTenant($owner, $tenant);
        $id = $this->standardDraft($this->company());
        $this->postJson("/api/v1/billing/invoices/{$id}/issue");

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/billing/invoices')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/billing/invoices/{$id}")->assertOk();
        $this->draft(['companyId' => $this->company('Other')])->assertForbidden();
        $this->postJson("/api/v1/billing/invoices/{$id}/payments", ['amountCents' => 1, 'method' => 'cash', 'paidOn' => '2026-12-15'])->assertForbidden();
        $this->postJson("/api/v1/billing/invoices/{$id}/void", ['reason' => 'nope'])->assertForbidden();
        $this->postJson("/api/v1/billing/invoices/{$id}/credit-notes", ['amountCents' => 1, 'reason' => 'nope'])->assertForbidden();
    }
}
