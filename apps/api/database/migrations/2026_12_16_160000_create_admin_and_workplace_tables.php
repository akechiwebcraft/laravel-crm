<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Workspace administration and workplace: module switches (feature-flags
 * service, per workspace), custom fields (metadata-service), and assets,
 * announcements, policies and expenses (workplace-service).
 * API keys reuse Sanctum's personal_access_tokens.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Only switched-off modules have a row.
        Schema::create('tenant_modules', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('module', 40);
            $table->boolean('enabled')->default(false);
            $table->foreignUuid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['tenant_id', 'module']);
        });

        Schema::create('custom_field_definitions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('entity', 20); // lead | contact | company
            $table->string('key', 40);
            $table->string('label', 80);
            $table->string('type', 15); // text | textarea | number | date | boolean | select | multiselect | email | url
            $table->boolean('required')->default(false);
            $table->json('options')->nullable();
            $table->string('help_text', 200)->nullable();
            $table->boolean('archived')->default(false);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'entity', 'key']);
        });

        Schema::create('assets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('asset_tag', 40)->nullable();
            $table->string('category', 60)->nullable();
            $table->string('make', 60)->nullable();
            $table->string('model', 60)->nullable();
            $table->string('serial_number', 80)->nullable();
            $table->date('purchase_date')->nullable();
            $table->unsignedBigInteger('purchase_cost_cents')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->string('status', 15)->default('AVAILABLE'); // AVAILABLE | ASSIGNED | MAINTENANCE | RETIRED | LOST
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'asset_tag']);
        });

        Schema::create('asset_assignments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('asset_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained()->cascadeOnDelete();
            $table->timestamp('assigned_at');
            $table->timestamp('returned_at')->nullable();
            $table->string('condition', 120)->nullable();
            $table->string('notes', 500)->nullable();
            $table->timestamps();
            $table->index(['asset_id', 'returned_at']);
        });

        Schema::create('announcements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title', 160);
            $table->text('body');
            $table->foreignUuid('department_id')->nullable()->constrained()->nullOnDelete(); // null = everyone
            $table->boolean('requires_ack')->default(false);
            $table->timestamp('published_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name')->nullable();
            $table->timestamps();
        });

        Schema::create('announcement_acks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('announcement_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('acked_at');
            $table->unique(['announcement_id', 'user_id']);
        });

        Schema::create('workplace_policies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title', 160);
            $table->string('category', 60)->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->longText('content');
            $table->boolean('requires_ack')->default(false);
            $table->date('effective_at')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('policy_acks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('policy_id')->constrained('workplace_policies')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->timestamp('acked_at');
            $table->unique(['policy_id', 'user_id', 'version']);
        });

        Schema::create('expense_reports', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_name');
            $table->string('title', 160);
            $table->string('status', 12)->default('DRAFT'); // DRAFT | SUBMITTED | APPROVED | REJECTED | REIMBURSED
            $table->char('currency', 3);
            $table->unsignedBigInteger('total_cents')->default(0);
            $table->timestamp('submitted_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('decided_by_name')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->string('decision_note', 500)->nullable();
            $table->timestamp('reimbursed_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('expense_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('report_id')->constrained('expense_reports')->cascadeOnDelete();
            $table->string('description', 200);
            $table->string('category', 60)->nullable();
            $table->unsignedBigInteger('amount_cents');
            $table->date('expense_date');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['expense_items', 'expense_reports', 'policy_acks', 'workplace_policies', 'announcement_acks', 'announcements', 'asset_assignments', 'assets', 'custom_field_definitions', 'tenant_modules'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
