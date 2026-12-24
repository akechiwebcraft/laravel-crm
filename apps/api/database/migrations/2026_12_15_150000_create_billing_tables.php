<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Workspace invoicing, adapted from services/billing-service.
 *
 * The Node service billed customer *tenants* from the platform admin; here a
 * workspace bills its own CRM companies. Kept from Node: line items, integer
 * cents + ISO currency, DRAFT → OPEN → PAID / VOID / UNCOLLECTIBLE, payments
 * with refunds, credit notes. Changed: numbers are per workspace and given at
 * issue (drafts can be deleted without leaving gaps); lines are rows, not
 * JSON; tax is a rate in basis points, not a hand-typed amount.
 * Not ported: plans, subscriptions, usage, dunning, checkout, webhooks, card
 * processing (payments are recorded, not charged).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('number', 20)->nullable(); // INV-2026-0001, set at issue
            $table->string('status', 15)->default('DRAFT'); // DRAFT | OPEN | PAID | VOID | UNCOLLECTIBLE
            $table->foreignUuid('company_id')->constrained()->restrictOnDelete();
            $table->foreignUuid('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUuid('deal_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained()->nullOnDelete();
            // Bill-to snapshot: an issued invoice must not change when the company is renamed.
            $table->string('bill_to_name', 200);
            $table->string('bill_to_email', 200)->nullable();
            $table->text('bill_to_address')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->unsignedSmallInteger('tax_rate_bp')->default(0); // 1800 = 18.00 %
            $table->string('tax_label', 40)->nullable();             // "GST", "VAT"…
            $table->unsignedBigInteger('subtotal_cents')->default(0);
            $table->unsignedBigInteger('discount_cents')->default(0);
            $table->unsignedBigInteger('tax_cents')->default(0);
            $table->unsignedBigInteger('total_cents')->default(0);
            $table->unsignedBigInteger('paid_cents')->default(0);     // succeeded, unrefunded payments
            $table->unsignedBigInteger('credited_cents')->default(0); // applied credit notes
            $table->date('issue_date')->nullable();
            $table->date('due_date')->nullable();
            $table->timestamp('issued_at')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->string('void_reason', 500)->nullable();
            $table->text('notes')->nullable();
            $table->text('terms')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['tenant_id', 'number']);
            $table->index(['tenant_id', 'status', 'due_date']);
            $table->index(['tenant_id', 'company_id']);
        });

        Schema::create('invoice_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('invoice_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('description', 500);
            // Hundredths, so 1.5 hours is 150: no float anywhere in the money path.
            $table->unsignedInteger('quantity_centi');
            $table->unsignedBigInteger('unit_cents');
            $table->unsignedBigInteger('amount_cents');
            $table->timestamps();
            $table->index(['invoice_id', 'position']);
        });

        Schema::create('invoice_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('invoice_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('amount_cents');
            $table->string('method', 20); // BANK_TRANSFER | CARD | CASH | CHEQUE | UPI | OTHER
            $table->string('reference', 120)->nullable();
            $table->date('paid_on');
            $table->string('status', 10)->default('SUCCEEDED'); // SUCCEEDED | REFUNDED
            $table->timestamp('refunded_at')->nullable();
            $table->string('refund_reason', 500)->nullable();
            $table->foreignUuid('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 120)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'invoice_id']);
            $table->index(['tenant_id', 'paid_on']);
        });

        Schema::create('credit_notes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('number', 20); // CN-2026-0001
            $table->foreignUuid('invoice_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('amount_cents');
            $table->string('reason', 500);
            $table->string('status', 10)->default('APPLIED'); // APPLIED | VOID
            $table->timestamp('voided_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('created_by_name', 120)->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'number']);
            $table->index(['tenant_id', 'invoice_id']);
        });

        Schema::create('invoice_activity', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('invoice_id')->constrained()->cascadeOnDelete();
            // created | issued | payment | refund | credit | credit_void | paid | reopened | voided | uncollectible
            $table->string('action', 20);
            $table->string('detail', 300)->nullable();
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'invoice_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('invoice_activity');
        Schema::dropIfExists('credit_notes');
        Schema::dropIfExists('invoice_payments');
        Schema::dropIfExists('invoice_lines');
        Schema::dropIfExists('invoices');
    }
};
