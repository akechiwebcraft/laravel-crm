<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Payroll, ported from services/payroll-service.
 *
 * - Money is integer cents + currency; percentages are integer basis points
 *   (12.5% = 1250) and hours are integer minutes, so nothing on a payslip is
 *   a float.
 * - Compensation belongs to an employee-directory record; per-hour lines use
 *   the minutes on that employee's APPROVED timesheets in the run period.
 * - There is no statutory tax engine: a deduction is withheld only because
 *   the workspace configured it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pay_components', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('key', 40);
            $table->string('name', 120);
            $table->string('description', 500)->nullable();
            $table->string('type', 24); // EARNING | DEDUCTION | EMPLOYER_CONTRIBUTION
            $table->string('calculation', 16); // FIXED_AMOUNT | PERCENT_OF_BASE | PER_HOUR
            $table->unsignedBigInteger('amount_cents')->nullable(); // fixed amount, or hourly rate for PER_HOUR
            $table->unsignedInteger('percent_bp')->nullable(); // basis points
            $table->boolean('taxable')->default(true);
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'key']);
        });

        Schema::create('employee_compensations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->string('employee_name', 160)->nullable();
            $table->unsignedBigInteger('base_annual_cents');
            $table->unsignedBigInteger('hourly_rate_cents')->nullable();
            $table->char('currency', 3);
            $table->string('pay_frequency', 12)->default('MONTHLY'); // WEEKLY | BIWEEKLY | SEMIMONTHLY | MONTHLY
            $table->date('effective_from');
            $table->date('effective_to')->nullable();
            $table->string('note', 500)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'employee_id', 'effective_from']);
        });

        Schema::create('payroll_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('reference', 40);
            $table->date('period_start');
            $table->date('period_end');
            $table->date('pay_date');
            $table->string('frequency', 12)->default('MONTHLY');
            $table->string('status', 10)->default('DRAFT'); // DRAFT | CALCULATED | APPROVED | PAID | CANCELLED
            $table->char('currency', 3);
            $table->unsignedInteger('employee_count')->default(0);
            $table->bigInteger('gross_cents')->default(0);
            $table->bigInteger('deductions_cents')->default(0);
            $table->bigInteger('net_cents')->default(0);
            $table->bigInteger('employer_cost_cents')->default(0);
            $table->unsignedInteger('total_minutes')->default(0);
            $table->json('skipped')->nullable();
            $table->json('warnings')->nullable();
            $table->string('note', 500)->nullable();
            $table->timestamp('calculated_at')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->foreignUuid('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['tenant_id', 'reference']);
        });

        Schema::create('payslips', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('run_id')->constrained('payroll_runs')->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            // The employee's login at calculation time: "my payslips" keys on it.
            $table->foreignUuid('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('employee_name', 160)->nullable();
            $table->char('currency', 3);
            $table->foreignUuid('compensation_id')->nullable()->constrained('employee_compensations')->nullOnDelete();
            $table->unsignedBigInteger('base_annual_cents')->default(0);
            $table->unsignedBigInteger('base_cents')->default(0);
            $table->unsignedInteger('minutes_worked')->default(0);
            $table->unsignedInteger('billable_minutes')->default(0);
            $table->bigInteger('gross_cents')->default(0);
            $table->bigInteger('deductions_cents')->default(0);
            $table->bigInteger('net_cents')->default(0);
            $table->bigInteger('employer_cost_cents')->default(0);
            $table->string('status', 8)->default('DRAFT'); // DRAFT | ISSUED | PAID
            $table->timestamps();
            $table->unique(['run_id', 'employee_id']);
            $table->index(['tenant_id', 'user_id', 'status']);
        });

        Schema::create('payslip_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('payslip_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('component_id')->nullable()->constrained('pay_components')->nullOnDelete();
            $table->string('component_key', 40);
            $table->string('component_name', 120);
            $table->string('type', 24);
            $table->string('calculation', 16);
            $table->unsignedInteger('quantity_minutes')->nullable();
            $table->unsignedBigInteger('rate_cents')->nullable();
            $table->unsignedInteger('percent_bp')->nullable();
            $table->bigInteger('amount_cents');
            $table->integer('sort_order')->default(0);
        });
    }

    public function down(): void
    {
        foreach (['payslip_lines', 'payslips', 'payroll_runs', 'employee_compensations', 'pay_components'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
