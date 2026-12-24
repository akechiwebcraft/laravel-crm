<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * HR / employee directory, ported from services/employee-service/prisma/schema.prisma.
 *
 * Differences from the Node schema, each deliberate:
 *  - `department` is a foreign key to the `departments` catalog instead of a
 *    free-text string, so a rename reaches every employee and a department
 *    that is still in use cannot be deleted out from under them.
 *  - The manager is a real `manager_id` link (the Node version mostly held a
 *    typed-in `manager_name`); `manager_name` stays as a display snapshot.
 *  - `availability_pct` is not stored: it is derived as 100 - allocation.
 *  - `rating` is the latest performance review's rating, never typed in.
 *  - Not ported: allocations/capacity periods, custom fields, import jobs,
 *    employee_projects (the project list comes from real project membership
 *    through the linked user instead).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('departments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'name']);
        });

        Schema::create('employees', function (Blueprint $table) {
            // Primary key declared up front so Postgres has it before the self-referencing foreign key.
            $table->uuid('id');
            $table->primary('id');
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            // Optional link to a workspace login. Uniqueness among live rows is
            // enforced in validation, so a soft-deleted profile does not block
            // re-linking the same user.
            $table->foreignUuid('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('first_name', 80)->nullable();
            $table->string('last_name', 80)->nullable();
            $table->string('name', 160);
            $table->string('email', 191)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('title', 120)->nullable();
            $table->foreignUuid('department_id')->nullable()->constrained('departments')->restrictOnDelete();
            $table->string('location', 120)->nullable();
            $table->string('employment_type', 12)->default('FULL_TIME'); // FULL_TIME | PART_TIME | CONTRACTOR | INTERN
            $table->string('status', 10)->default('ACTIVE'); // ACTIVE | ON_LEAVE | NOTICE | INACTIVE
            $table->foreignUuid('manager_id')->nullable()->constrained('employees')->nullOnDelete();
            $table->string('manager_name', 160)->nullable();
            $table->unsignedTinyInteger('allocation_pct')->default(0);
            $table->boolean('billable')->default(true);
            $table->decimal('rating', 2, 1)->nullable();
            $table->date('joined_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'department_id']);
            $table->index(['tenant_id', 'manager_id']);
            $table->index(['tenant_id', 'user_id']);
            $table->index(['tenant_id', 'deleted_at']);
        });

        Schema::create('employee_skills', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->string('name', 60);
            $table->unsignedTinyInteger('level')->default(3); // 1–5 proficiency
            $table->timestamps();
            $table->unique(['employee_id', 'name']);
            $table->index(['tenant_id', 'name']);
        });

        Schema::create('employee_reviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->string('period', 40); // e.g. "H1 2026"
            $table->decimal('rating', 2, 1);
            $table->unsignedTinyInteger('goals_met')->nullable(); // 0–100 % of goals met
            $table->text('summary')->nullable();
            $table->foreignUuid('reviewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reviewer_name', 120)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'employee_id']);
        });

        Schema::create('employee_feedback', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->string('type', 14)->default('PRAISE'); // PRAISE | CONSTRUCTIVE | PEER | MANAGER
            $table->text('body');
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'employee_id']);
        });

        Schema::create('employee_timeline', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            // joined | role_change | department_change | status_change | manager_change | review
            $table->string('action', 30);
            $table->string('title', 200);
            $table->text('detail')->nullable();
            $table->date('date');
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'employee_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employee_timeline');
        Schema::dropIfExists('employee_feedback');
        Schema::dropIfExists('employee_reviews');
        Schema::dropIfExists('employee_skills');
        Schema::dropIfExists('employees');
        Schema::dropIfExists('departments');
    }
};
