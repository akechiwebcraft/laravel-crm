<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Projects, ported from services/project-service/prisma/schema.prisma
 * (Project, ProjectMember, ProjectComment). Comments are plain text here
 * (the Node version stores sanitized TipTap HTML). Budget is integer cents.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->string('code', 30)->nullable();
            // The client is a CRM company; client_name snapshots its name.
            $table->foreignUuid('client_id')->nullable()->constrained('companies')->nullOnDelete();
            $table->string('client_name', 160)->nullable();
            $table->text('description')->nullable();
            $table->string('status', 20)->default('PLANNING'); // PLANNING | ACTIVE | ON_HOLD | AT_RISK | COMPLETED | CANCELLED
            $table->string('priority', 10)->default('MEDIUM'); // LOW | MEDIUM | HIGH | CRITICAL
            $table->unsignedTinyInteger('progress')->default(0);
            $table->unsignedBigInteger('budget_cents')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->date('start_date')->nullable();
            $table->date('due_date')->nullable();
            $table->boolean('is_internal')->default(false);
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->timestamp('archived_at')->nullable();
            $table->softDeletes();
            $table->unique(['tenant_id', 'code']);
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'deleted_at']);
        });

        Schema::create('project_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('project_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('role', 10)->default('MEMBER'); // OWNER | MANAGER | MEMBER | VIEWER
            $table->timestamps();
            $table->unique(['project_id', 'user_id']);
        });

        Schema::create('project_comments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('project_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->text('body');
            $table->timestamps();
            $table->index(['tenant_id', 'project_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_comments');
        Schema::dropIfExists('project_members');
        Schema::dropIfExists('projects');
    }
};
