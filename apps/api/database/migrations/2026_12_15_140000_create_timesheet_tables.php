<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Weekly timesheets, ported from services/timesheet-service/prisma/schema.prisma.
 *
 * Time is stored as integer minutes (the Node version used float hours, which
 * drift when summed). Comments, approvals and activity are one history table.
 * Not ported: backdated requests, locked periods, tenant settings and the
 * status catalog.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('timesheets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->date('period_start'); // always a Monday
            $table->date('period_end');   // the following Sunday
            $table->string('status', 10)->default('DRAFT'); // DRAFT | SUBMITTED | APPROVED | REJECTED
            $table->unsignedInteger('total_minutes')->default(0);
            $table->unsignedInteger('billable_minutes')->default(0);
            $table->unsignedInteger('target_minutes')->default(2400);
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('decided_by_name', 120)->nullable();
            $table->text('decision_note')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'user_id', 'period_start']);
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('timesheet_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('timesheet_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->foreignUuid('project_id')->nullable()->constrained()->nullOnDelete();
            $table->string('project_name', 160)->nullable();
            $table->foreignUuid('task_id')->nullable()->constrained()->nullOnDelete();
            $table->string('task_key', 20)->nullable();
            $table->string('task_title', 200)->nullable();
            $table->unsignedSmallInteger('minutes');
            $table->boolean('billable')->default(true);
            $table->string('note', 500)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'user_id', 'date']);
            $table->index(['tenant_id', 'task_id']);
        });

        Schema::create('timesheet_activity', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('timesheet_id')->constrained()->cascadeOnDelete();
            // created | submitted | recalled | approved | rejected | comment
            $table->string('action', 20);
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->text('note')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'timesheet_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('timesheet_activity');
        Schema::dropIfExists('timesheet_entries');
        Schema::dropIfExists('timesheets');
    }
};
