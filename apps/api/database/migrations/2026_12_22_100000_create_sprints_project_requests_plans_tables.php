<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tables the original Node CRM's UI reads that this API did not have yet:
 * sprints (task-service Sprint), project requests (project-service
 * ProjectRequest) and the public plan catalog (billing-service Plan, shown on
 * the marketing pricing page).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sprints', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->string('name');
            $table->text('goal')->nullable();
            $table->string('status', 20)->default('PLANNED');
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::table('tasks', function (Blueprint $table) {
            $table->foreignUuid('sprint_id')->nullable()->after('project_id')->constrained('sprints')->nullOnDelete();
            $table->index(['tenant_id', 'sprint_id']);
        });

        Schema::create('project_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->string('status', 20)->default('DRAFT');
            $table->string('priority', 20)->nullable();
            $table->string('department')->nullable();
            $table->foreignUuid('requested_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('requested_by')->nullable();
            $table->bigInteger('budget_cents')->nullable();
            $table->string('currency', 3)->default('USD');
            $table->string('decided_by')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->text('decision_note')->nullable();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        // Platform-wide, not per workspace: the same catalog every visitor sees.
        Schema::create('plans', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('code')->unique();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('tier', 20)->default('STARTER');
            $table->string('interval', 10)->default('MONTH');
            $table->integer('price_cents')->default(0);
            $table->string('currency', 3)->default('USD');
            $table->json('features')->nullable();
            $table->integer('seats')->nullable();
            $table->integer('trial_days')->default(0);
            $table->boolean('is_public')->default(true);
            $table->string('status', 20)->default('ACTIVE');
            $table->integer('sort_order')->default(0);
            $table->timestamps();
            $table->softDeletes();
            $table->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('plans');
        Schema::dropIfExists('project_requests');
        Schema::table('tasks', function (Blueprint $table) {
            $table->dropConstrainedForeignId('sprint_id');
        });
        Schema::dropIfExists('sprints');
    }
};
