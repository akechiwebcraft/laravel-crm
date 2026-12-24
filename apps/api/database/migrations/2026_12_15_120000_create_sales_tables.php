<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sales, ported from services/sales-service/prisma/schema.prisma
 * (DealStage, Deal, DealActivity). Amount is integer cents + currency.
 * Not ported yet: members, governance, timeline, targets/forecast.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Per-tenant pipeline stage catalog; drives board columns and won/lost.
        Schema::create('deal_stages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('key', 40);
            $table->string('label', 80);
            $table->unsignedTinyInteger('probability')->default(0);
            $table->string('color', 20)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->boolean('is_won')->default(false);
            $table->boolean('is_lost')->default(false);
            $table->timestamps();
            $table->unique(['tenant_id', 'key']);
        });

        Schema::create('deals', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->foreignUuid('company_id')->nullable()->constrained('companies')->nullOnDelete();
            $table->string('account', 160)->nullable(); // company name snapshot
            $table->string('contact_name', 160)->nullable();
            $table->string('stage', 40);
            $table->string('status', 10)->default('OPEN'); // OPEN | WON | LOST, derived from the stage
            $table->unsignedBigInteger('amount_cents')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->unsignedTinyInteger('probability')->default(0);
            $table->foreignUuid('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('owner_name', 120)->nullable();
            $table->string('source', 60)->nullable();
            $table->date('expected_close_date')->nullable();
            $table->timestamp('won_at')->nullable();
            $table->timestamp('lost_at')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['tenant_id', 'stage']);
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'deleted_at']);
        });

        Schema::create('deal_activities', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('deal_id')->constrained()->cascadeOnDelete();
            $table->string('action', 40); // created | stage_change | note | updated
            $table->foreignUuid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->text('detail')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['tenant_id', 'deal_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deal_activities');
        Schema::dropIfExists('deals');
        Schema::dropIfExists('deal_stages');
    }
};
