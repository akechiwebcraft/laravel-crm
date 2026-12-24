<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Leave and attendance, ported from services/leave-service and
 * services/attendance-service.
 *
 * Leave amounts are integer HALF-DAYS (`*_halves`: 3 = 1.5 days); the Node
 * version used floats. Requested days are counted by the server (weekdays
 * minus holidays) instead of trusting the client's `days`. A leave type's
 * policy (tracked or not, default yearly allowance, how far below zero it may
 * go) lives on the type itself: the Node policy table's accrual settings were
 * never applied by any code.
 *
 * Not ported: accrual jobs, location-specific holiday calendars, shifts and
 * rosters.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leave_types', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('code', 12);
            $table->string('color', 7)->nullable();
            $table->boolean('is_paid')->default(true);
            $table->boolean('allow_half_day')->default(true);
            $table->boolean('requires_approval')->default(true);
            // Tracked types need a balance; untracked ones (e.g. unpaid) do not.
            $table->boolean('tracks_balance')->default(true);
            $table->unsignedSmallInteger('yearly_allowance_halves')->default(0);
            $table->unsignedSmallInteger('negative_cap_halves')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['tenant_id', 'code']);
        });

        Schema::create('leave_balances', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('leave_type_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('year');
            $table->unsignedSmallInteger('allocated_halves')->default(0);
            $table->unsignedSmallInteger('carry_forward_halves')->default(0);
            $table->smallInteger('adjustment_halves')->default(0);
            $table->unsignedSmallInteger('used_halves')->default(0);
            $table->unsignedSmallInteger('pending_halves')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'user_id', 'leave_type_id', 'year']);
        });

        Schema::create('leave_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->foreignUuid('leave_type_id')->constrained()->restrictOnDelete();
            $table->date('start_date');
            $table->date('end_date');
            $table->boolean('half_day')->default(false);
            $table->unsignedSmallInteger('days_halves');
            $table->string('reason', 1000)->nullable();
            $table->string('status', 10)->default('PENDING'); // PENDING | APPROVED | REJECTED | CANCELLED
            $table->timestamp('decided_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('decided_by_name', 120)->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'user_id', 'start_date']);
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('holidays', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->date('date');
            $table->boolean('is_optional')->default(false);
            $table->timestamps();
            $table->unique(['tenant_id', 'date']);
        });

        Schema::create('attendance_records', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->date('date'); // the employee's local calendar day
            $table->timestamp('check_in')->nullable();
            $table->timestamp('check_out')->nullable();
            $table->unsignedSmallInteger('work_minutes')->default(0);
            $table->string('notes', 500)->nullable();
            $table->boolean('regularized')->default(false);
            $table->timestamps();
            $table->unique(['tenant_id', 'user_id', 'date']);
            $table->index(['tenant_id', 'date']);
        });

        Schema::create('attendance_regularizations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->date('date');
            $table->timestamp('requested_check_in');
            $table->timestamp('requested_check_out');
            $table->string('reason', 1000);
            $table->string('status', 10)->default('PENDING'); // PENDING | APPROVED | REJECTED
            $table->timestamp('decided_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('decided_by_name', 120)->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'user_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_regularizations');
        Schema::dropIfExists('attendance_records');
        Schema::dropIfExists('holidays');
        Schema::dropIfExists('leave_requests');
        Schema::dropIfExists('leave_balances');
        Schema::dropIfExists('leave_types');
    }
};
