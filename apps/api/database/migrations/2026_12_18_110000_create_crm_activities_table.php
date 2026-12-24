<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * CRM activities (ported from crm-service's CrmActivity): calls, emails,
 * meetings, notes and follow-up tasks logged against a lead, contact or
 * company. "Overdue" is derived (scheduled and past due), not stored.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_activities', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('type', 20); // call | email | meeting | note | task
            $table->string('subject', 200);
            $table->text('detail')->nullable();
            $table->string('direction', 10)->nullable(); // inbound | outbound (calls, emails)
            $table->string('status', 20)->default('done'); // done | scheduled
            $table->string('related_type', 20); // lead | contact | company
            $table->uuid('related_id');
            $table->string('related_name')->nullable(); // snapshot, survives renames and deletes
            $table->timestamp('due_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignUuid('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['tenant_id', 'related_type', 'related_id']);
            $table->index(['tenant_id', 'status', 'due_at']);
            $table->index(['tenant_id', 'created_at']);
        });

        if (! Schema::hasColumn('companies', 'last_activity_at')) {
            Schema::table('companies', function (Blueprint $table) {
                $table->timestamp('last_activity_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('crm_activities');
        if (Schema::hasColumn('companies', 'last_activity_at')) {
            Schema::table('companies', function (Blueprint $table) {
                $table->dropColumn('last_activity_at');
            });
        }
    }
};
