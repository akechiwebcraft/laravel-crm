<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Report builder and global search (reporting-service, search-service).
 *
 * Reports run straight against the live tables through an allowlist, so
 * there is no read-model to ingest into and nothing goes stale.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('report_definitions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('description', 500)->nullable();
            $table->string('dataset', 40);
            $table->json('definition');
            $table->string('visibility', 10)->default('PERSONAL'); // PERSONAL | TENANT
            $table->foreignUuid('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('owner_name')->nullable();
            $table->timestamp('last_run_at')->nullable();
            $table->unsignedInteger('last_row_count')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'visibility']);
        });

        // A report pinned to someone's dashboard.
        Schema::create('report_pins', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('report_id')->constrained('report_definitions')->cascadeOnDelete();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['user_id', 'report_id']);
        });

        Schema::create('search_queries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('q', 200);
            $table->string('type', 30)->nullable();
            $table->unsignedInteger('result_count')->default(0);
            $table->timestamp('created_at')->nullable();
            $table->index(['tenant_id', 'user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('search_queries');
        Schema::dropIfExists('report_pins');
        Schema::dropIfExists('report_definitions');
    }
};
