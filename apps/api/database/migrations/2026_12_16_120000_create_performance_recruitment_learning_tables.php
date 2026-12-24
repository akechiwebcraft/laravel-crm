<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Performance (services/performance-service), recruitment
 * (services/recruitment-service) and skills & learning
 * (services/talentory-service).
 *
 * - Review forms are generated when a cycle opens (a self review for every
 *   linked employee, a manager review when their manager has a login); the
 *   person reviewed sees submitted manager/peer forms only once the cycle is
 *   closed. Ratings are whole numbers 1-5.
 * - Salaries and offers are integer cents + currency.
 * - Skill endorsements key on (employee, skill name) because HR edits replace
 *   skill rows wholesale.
 * - Not ported: requisition/offer approval workflows, skill claims,
 *   competencies, assessments, calibration.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('goals', function (Blueprint $table) {
            // Primary key declared up front so Postgres has it before the self-referencing foreign key.
            $table->uuid('id');
            $table->primary('id');
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->foreignUuid('parent_id')->nullable()->constrained('goals')->nullOnDelete();
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->string('status', 10)->default('ACTIVE'); // DRAFT | ACTIVE | COMPLETED | CANCELLED
            $table->date('due_date')->nullable();
            $table->unsignedTinyInteger('progress')->default(0); // 0-100
            $table->unsignedTinyInteger('weight')->default(1);   // 1-10
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['tenant_id', 'user_id', 'status']);
        });

        Schema::create('goal_checkins', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('goal_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->unsignedTinyInteger('progress');
            $table->string('note', 1000)->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('review_cycles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->date('period_start');
            $table->date('period_end');
            $table->date('self_due')->nullable();
            $table->date('manager_due')->nullable();
            $table->string('status', 10)->default('DRAFT'); // DRAFT | OPEN | CLOSED
            $table->timestamp('opened_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('review_forms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('cycle_id')->constrained('review_cycles')->cascadeOnDelete();
            $table->foreignUuid('subject_id')->constrained('users')->cascadeOnDelete();
            $table->string('subject_name', 120)->nullable();
            $table->foreignUuid('reviewer_id')->constrained('users')->cascadeOnDelete();
            $table->string('reviewer_name', 120)->nullable();
            $table->string('type', 8); // SELF | MANAGER | PEER
            $table->string('status', 10)->default('PENDING'); // PENDING | SUBMITTED
            $table->unsignedTinyInteger('rating')->nullable(); // 1-5
            $table->text('strengths')->nullable();
            $table->text('improvements')->nullable();
            $table->text('summary')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamps();
            $table->unique(['cycle_id', 'subject_id', 'reviewer_id', 'type']);
            $table->index(['tenant_id', 'reviewer_id', 'status']);
        });

        Schema::create('requisitions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title', 160);
            $table->foreignUuid('department_id')->nullable()->constrained('departments')->nullOnDelete();
            $table->string('location', 120)->nullable();
            $table->unsignedSmallInteger('headcount')->default(1);
            $table->string('status', 10)->default('OPEN'); // DRAFT | OPEN | ON_HOLD | CLOSED | CANCELLED
            $table->string('priority', 8)->default('MEDIUM'); // LOW | MEDIUM | HIGH | URGENT
            $table->text('description')->nullable();
            $table->unsignedBigInteger('salary_min_cents')->nullable();
            $table->unsignedBigInteger('salary_max_cents')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->foreignUuid('hiring_manager_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('hiring_manager_name', 120)->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('candidates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('requisition_id')->nullable()->constrained()->nullOnDelete();
            $table->string('first_name', 80);
            $table->string('last_name', 80)->nullable();
            $table->string('email', 191);
            $table->string('phone', 40)->nullable();
            $table->string('linkedin_url', 300)->nullable();
            $table->string('current_company', 160)->nullable();
            $table->string('current_title', 160)->nullable();
            $table->string('stage', 12)->default('NEW'); // NEW | SCREENING | INTERVIEW | OFFER | HIRED | REJECTED | WITHDRAWN
            $table->string('source', 60)->nullable();
            $table->text('notes')->nullable();
            $table->foreignUuid('employee_id')->nullable()->constrained()->nullOnDelete(); // set when hired
            $table->timestamps();
            $table->unique(['tenant_id', 'requisition_id', 'email']);
            $table->index(['tenant_id', 'stage']);
        });

        Schema::create('interviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('candidate_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('interviewer_id')->constrained('users')->cascadeOnDelete();
            $table->string('interviewer_name', 120)->nullable();
            $table->timestamp('scheduled_at');
            $table->unsignedSmallInteger('duration_mins')->default(60);
            $table->string('type', 12)->default('PANEL'); // PANEL | TECHNICAL | HR | CULTURE
            $table->string('location', 200)->nullable();
            $table->string('status', 10)->default('SCHEDULED'); // SCHEDULED | COMPLETED | CANCELLED | NO_SHOW
            $table->unsignedTinyInteger('rating')->nullable(); // 1-5
            $table->string('recommendation', 10)->nullable(); // HIRE | NO_HIRE | UNSURE
            $table->text('feedback')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'interviewer_id', 'status']);
        });

        Schema::create('offers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('candidate_id')->constrained()->cascadeOnDelete();
            $table->string('status', 10)->default('DRAFT'); // DRAFT | EXTENDED | ACCEPTED | DECLINED | REVOKED
            $table->unsignedBigInteger('base_salary_cents');
            $table->char('currency', 3);
            $table->date('start_date')->nullable();
            $table->date('expires_on')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('extended_at')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
        });

        Schema::create('learning_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 200);
            $table->string('type', 14)->default('COURSE'); // COURSE | BOOK | CERTIFICATION | MENTORING | OTHER
            $table->string('url', 500)->nullable();
            $table->string('skill', 60)->nullable();
            $table->string('status', 12)->default('NOT_STARTED'); // NOT_STARTED | IN_PROGRESS | COMPLETED
            $table->unsignedTinyInteger('progress')->default(0);
            $table->unsignedSmallInteger('duration_hours')->nullable();
            $table->date('due_date')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignUuid('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('assigned_by_name', 120)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'user_id', 'status']);
        });

        Schema::create('skill_endorsements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->string('skill', 60); // lower-case
            $table->foreignUuid('endorser_id')->constrained('users')->cascadeOnDelete();
            $table->string('endorser_name', 120)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->unique(['employee_id', 'skill', 'endorser_id']);
        });

        Schema::create('job_roles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('level', 40)->nullable();
            $table->string('description', 1000)->nullable();
            // [{name, level}] the role expects, level 1-5
            $table->json('required_skills')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'name']);
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->foreignUuid('job_role_id')->nullable()->after('title')->constrained('job_roles')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('employees', function (Blueprint $table) {
            $table->dropConstrainedForeignId('job_role_id');
        });
        foreach (['job_roles', 'skill_endorsements', 'learning_items', 'offers', 'interviews', 'candidates', 'requisitions', 'review_forms', 'review_cycles', 'goal_checkins', 'goals'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
