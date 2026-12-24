<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * In-app notifications (services/notification-service), personal notes
 * (ops-service Note) and the knowledge base (knowledge-base-service).
 *
 * Notifications here are in-app only: email/SMS delivery, templates, digests
 * and retries are not ported. A user may mute a category; nothing is ever
 * sent to the person who caused it.
 *
 * The knowledge base is per workspace (Node's was one global help centre for
 * the SaaS). Helpful/not-helpful is one vote per person per article (Node
 * counted every click).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('category', 30); // task | ticket | timesheet | leave | attendance | kb
            $table->string('title', 200);
            $table->string('body', 500)->nullable();
            $table->string('link', 300)->nullable(); // app path, e.g. /help/tickets/<id>
            $table->string('actor_name', 120)->nullable();
            $table->timestamp('read_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'user_id', 'read_at']);
            $table->index(['tenant_id', 'user_id', 'created_at']);
        });

        Schema::create('notification_mutes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('category', 30);
            $table->timestamps();
            $table->unique(['tenant_id', 'user_id', 'category']);
        });

        Schema::create('notes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->text('text');
            $table->string('color', 12)->default('amber');
            $table->string('category', 40)->default('General');
            $table->string('status', 20)->default('NOT_STARTED'); // NOT_STARTED | IN_PROGRESS | DONE
            $table->boolean('archived')->default(false);
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
            $table->index(['tenant_id', 'user_id', 'archived', 'position']);
        });

        Schema::create('kb_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('slug', 90);
            $table->string('description', 300)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['tenant_id', 'slug']);
        });

        Schema::create('kb_articles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title', 200);
            $table->string('slug', 210);
            $table->string('summary', 300)->nullable();
            $table->longText('body');
            $table->string('status', 10)->default('DRAFT'); // DRAFT | PUBLISHED | ARCHIVED
            $table->foreignUuid('category_id')->nullable()->constrained('kb_categories')->nullOnDelete();
            $table->json('tags')->nullable();
            $table->boolean('is_featured')->default(false);
            $table->unsignedInteger('views')->default(0);
            $table->unsignedInteger('helpful_count')->default(0);
            $table->unsignedInteger('not_helpful_count')->default(0);
            $table->timestamp('published_at')->nullable();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['tenant_id', 'slug']);
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('kb_article_votes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('article_id')->constrained('kb_articles')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->boolean('helpful');
            $table->timestamps();
            $table->unique(['article_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kb_article_votes');
        Schema::dropIfExists('kb_articles');
        Schema::dropIfExists('kb_categories');
        Schema::dropIfExists('notes');
        Schema::dropIfExists('notification_mutes');
        Schema::dropIfExists('notifications');
    }
};
