<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Help-desk tickets, ported from services/help-service/prisma/schema.prisma.
 *
 * Differences: tickets get a per-tenant number (TCK-1…); the category is a
 * foreign key to the catalog; tags are a JSON list; comments are plain text
 * (the Node version stores sanitised TipTap). Not ported: watchers, reactions,
 * attachments, custom fields, KB articles, email-in replies.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ticket_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'name']);
        });

        Schema::create('tickets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->foreignUuid('reporter_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reporter_name', 120)->nullable();
            $table->string('subject', 200);
            $table->text('body')->nullable();
            $table->string('status', 10)->default('OPEN'); // OPEN | PENDING | RESOLVED | CLOSED
            $table->string('priority', 10)->default('MEDIUM'); // LOW | MEDIUM | HIGH | URGENT
            $table->foreignUuid('category_id')->nullable()->constrained('ticket_categories')->nullOnDelete();
            $table->foreignUuid('assignee_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('assignee_name', 120)->nullable();
            $table->json('tags')->nullable();
            $table->timestamp('first_response_at')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'number']);
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'reporter_id']);
            $table->index(['tenant_id', 'assignee_id']);
        });

        Schema::create('ticket_comments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->text('body');
            // Internal staff note, never shown to the reporter.
            $table->boolean('internal')->default(false);
            $table->timestamps();
            $table->index(['tenant_id', 'ticket_id']);
        });

        Schema::create('ticket_activity', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            // created | status_changed | priority_changed | assigned | unassigned | category_changed
            $table->string('action', 30);
            $table->string('detail', 300)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'ticket_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ticket_activity');
        Schema::dropIfExists('ticket_comments');
        Schema::dropIfExists('tickets');
        Schema::dropIfExists('ticket_categories');
    }
};
