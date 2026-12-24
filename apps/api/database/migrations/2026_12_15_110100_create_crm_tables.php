<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * CRM module, ported from services/crm-service/prisma/schema.prisma
 * (Lead, Contact, Company). Money is stored as integer cents + explicit
 * currency (the Node schema's Float `value`/`annualRevenue` became
 * `value_cents`/`annual_revenue_cents`). Postgres String[] tags and JSONB
 * customFields become MySQL JSON columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('companies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->string('domain')->nullable();
            $table->string('website')->nullable();
            $table->string('industry', 120)->nullable();
            $table->string('size', 20)->nullable(); // headcount band, e.g. "51-200"
            $table->string('location', 160)->nullable();
            $table->string('owner_name', 120)->nullable();
            $table->string('status', 20)->default('PROSPECT'); // PROSPECT | CUSTOMER | PARTNER | CHURNED
            $table->unsignedBigInteger('annual_revenue_cents')->nullable();
            $table->char('currency', 3)->nullable();
            $table->json('tags')->nullable();
            $table->json('custom_fields')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'deleted_at']);
            $table->index(['tenant_id', 'created_at']);
            $table->index(['tenant_id', 'name']);
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('first_name', 80)->nullable();
            $table->string('last_name', 80)->nullable();
            $table->string('name', 160)->nullable(); // composed display name
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('title', 120)->nullable();
            $table->string('company', 160)->nullable();
            $table->foreignUuid('company_id')->nullable()->constrained('companies')->nullOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->string('status', 20)->default('ACTIVE'); // ACTIVE | INACTIVE | LEAD
            $table->json('tags')->nullable();
            $table->string('avatar_url')->nullable();
            $table->json('custom_fields')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'company_id']);
            $table->index(['tenant_id', 'deleted_at']);
            $table->index(['tenant_id', 'created_at']);
        });

        Schema::create('leads', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->string('company', 160)->nullable();
            $table->string('title', 120)->nullable();
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('status', 20)->default('NEW'); // NEW | CONTACTED | QUALIFIED | UNQUALIFIED | CONVERTED
            $table->string('source', 60)->nullable(); // web | referral | event | outbound | partner
            $table->string('owner_name', 120)->nullable();
            $table->unsignedTinyInteger('score')->nullable(); // 0–100
            $table->unsignedBigInteger('value_cents')->nullable();
            $table->char('currency', 3)->nullable();
            $table->json('tags')->nullable();
            $table->foreignUuid('converted_contact_id')->nullable()->constrained('contacts')->nullOnDelete();
            $table->json('custom_fields')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'deleted_at']);
            $table->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('leads');
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('companies');
    }
};
