<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * WBS plans (services/wbs-service) and approval workflows
 * (services/workflow-service).
 *
 * WBS: hours are integer minutes and cost is integer cents in the plan's
 * currency; plan totals are summed from tasks on read, never stored. Only a
 * DRAFT or REJECTED plan can be edited; approval snapshots a baseline.
 * Not ported: resource pool and task↔resource links.
 *
 * Workflow: a definition is an ordered list of steps (condition | approval |
 * notify), versioned on every edit; an instance keeps a copy of the steps it
 * started with, so editing a definition never changes a running request.
 * Not ported: event/cron triggers, HTTP action steps, delay steps, SLA timers.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wbs_plans', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 160);
            $table->string('version', 40)->nullable();
            $table->string('status', 10)->default('DRAFT'); // DRAFT | IN_REVIEW | APPROVED | REJECTED
            $table->char('currency', 3);
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->foreignUuid('submitted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('decided_at')->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('wbs_milestones', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('plan_id')->constrained('wbs_plans')->cascadeOnDelete();
            $table->string('name', 160);
            $table->date('due_date')->nullable();
            $table->integer('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('wbs_tasks', function (Blueprint $table) {
            // Primary key declared up front so Postgres has it before the self-referencing foreign key.
            $table->uuid('id');
            $table->primary('id');
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('plan_id')->constrained('wbs_plans')->cascadeOnDelete();
            $table->foreignUuid('milestone_id')->nullable()->constrained('wbs_milestones')->nullOnDelete();
            $table->foreignUuid('parent_id')->nullable()->constrained('wbs_tasks')->cascadeOnDelete();
            $table->string('wbs_code', 20)->nullable();
            $table->string('name', 200);
            $table->foreignUuid('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->string('status', 12)->default('NOT_STARTED'); // NOT_STARTED | IN_PROGRESS | DONE | BLOCKED
            $table->unsignedInteger('minutes')->default(0);
            $table->unsignedBigInteger('cost_cents')->default(0);
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->integer('sort_order')->default(0);
            $table->timestamps();
            $table->index(['plan_id', 'sort_order']);
        });

        Schema::create('wbs_dependencies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('plan_id')->constrained('wbs_plans')->cascadeOnDelete();
            $table->foreignUuid('from_task_id')->constrained('wbs_tasks')->cascadeOnDelete(); // prerequisite
            $table->foreignUuid('to_task_id')->constrained('wbs_tasks')->cascadeOnDelete();   // dependent
            $table->string('type', 2)->default('FS'); // FS | SS | FF | SF
            $table->timestamp('created_at')->nullable();
            $table->unique(['from_task_id', 'to_task_id']);
        });

        Schema::create('wbs_baselines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('plan_id')->constrained('wbs_plans')->cascadeOnDelete();
            $table->string('label', 120);
            $table->unsignedInteger('total_minutes');
            $table->unsignedBigInteger('total_cost_cents');
            $table->unsignedInteger('task_count');
            $table->foreignUuid('captured_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
        });

        // Approval trail and activity in one timeline.
        Schema::create('wbs_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('plan_id')->constrained('wbs_plans')->cascadeOnDelete();
            $table->string('action', 30);
            $table->string('detail', 1000)->nullable();
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('workflow_definitions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('key', 60);
            $table->string('name', 120);
            $table->string('description', 1000)->nullable();
            $table->string('entity_type', 40)->default('request'); // what an instance is about
            $table->boolean('is_active')->default(false);
            $table->unsignedInteger('version')->default(1);
            $table->json('steps');
            $table->json('fields')->nullable(); // form fields a requester fills in: [{key,label,type}]
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['tenant_id', 'key']);
        });

        Schema::create('workflow_instances', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('definition_id')->constrained('workflow_definitions')->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->json('steps'); // the steps it started with
            $table->string('title', 200);
            $table->json('payload');
            $table->string('status', 10)->default('RUNNING'); // RUNNING | WAITING | COMPLETED | REJECTED | CANCELLED
            $table->unsignedSmallInteger('current_step')->default(0);
            $table->foreignUuid('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('requested_by_name', 120)->nullable();
            $table->string('cancel_reason', 500)->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'requested_by']);
        });

        Schema::create('workflow_approvals', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('instance_id')->constrained('workflow_instances')->cascadeOnDelete();
            $table->unsignedSmallInteger('step_index');
            $table->string('step_name', 120);
            $table->string('mode', 3)->default('ANY'); // ANY | ALL
            $table->string('status', 10)->default('PENDING'); // PENDING | APPROVED | REJECTED | CANCELLED
            $table->json('approvers'); // user ids
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('workflow_approval_actions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('approval_id')->constrained('workflow_approvals')->cascadeOnDelete();
            $table->foreignUuid('actor_id')->constrained('users')->cascadeOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->string('decision', 8); // APPROVE | REJECT
            $table->string('comment', 1000)->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('workflow_instance_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('instance_id')->constrained('workflow_instances')->cascadeOnDelete();
            $table->smallInteger('step_index')->nullable();
            $table->string('kind', 20); // started | condition | approval | decision | notify | completed | rejected | cancelled
            $table->string('message', 1000);
            $table->string('actor_name', 120)->nullable();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        foreach (['workflow_instance_events', 'workflow_approval_actions', 'workflow_approvals', 'workflow_instances', 'workflow_definitions',
            'wbs_events', 'wbs_baselines', 'wbs_dependencies', 'wbs_tasks', 'wbs_milestones', 'wbs_plans'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
