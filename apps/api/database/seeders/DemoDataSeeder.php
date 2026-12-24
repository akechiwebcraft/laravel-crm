<?php

namespace Database\Seeders;

use App\Models\Tenant;
use App\Models\User;
use App\Tenancy\CurrentTenant;
use Database\Seeders\Demo\BillingSeeder;
use Database\Seeders\Demo\CrmSeeder;
use Database\Seeders\Demo\DemoWorld;
use Database\Seeders\Demo\KnowledgeBaseSeeder;
use Database\Seeders\Demo\LearningSeeder;
use Database\Seeders\Demo\LeaveAttendanceSeeder;
use Database\Seeders\Demo\NotesSeeder;
use Database\Seeders\Demo\PayrollSeeder;
use Database\Seeders\Demo\PeopleSeeder;
use Database\Seeders\Demo\PerformanceSeeder;
use Database\Seeders\Demo\PlanSeeder;
use Database\Seeders\Demo\ProjectSeeder;
use Database\Seeders\Demo\RecruitmentSeeder;
use Database\Seeders\Demo\ReportSeeder;
use Database\Seeders\Demo\SalesSeeder;
use Database\Seeders\Demo\TaskSeeder;
use Database\Seeders\Demo\TicketSeeder;
use Database\Seeders\Demo\TimesheetSeeder;
use Database\Seeders\Demo\WbsSeeder;
use Database\Seeders\Demo\WorkflowSeeder;
use Database\Seeders\Demo\WorkplaceSeeder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Sample data for every module, so a fresh clone opens with something on
 * every page. Run it with `php artisan crm:setup --demo`, or directly:
 * `php artisan db:seed --class=DemoDataSeeder`.
 *
 * Every company, person and figure is invented; e-mail addresses use the
 * reserved .test domain, so nothing can ever be mailed to a real person.
 *
 * It never mixes with real records: it runs only in a workspace that has no
 * records yet (so a second run does nothing), all or nothing, and never in
 * production.
 */
class DemoDataSeeder extends Seeder
{
    /** In order: later modules point at records made by earlier ones. */
    private const MODULES = [
        PlanSeeder::class,
        PeopleSeeder::class,
        CrmSeeder::class,
        SalesSeeder::class,
        ProjectSeeder::class,
        TaskSeeder::class,
        LeaveAttendanceSeeder::class,
        TimesheetSeeder::class,
        TicketSeeder::class,
        BillingSeeder::class,
        KnowledgeBaseSeeder::class,
        PerformanceSeeder::class,
        RecruitmentSeeder::class,
        LearningSeeder::class,
        PayrollSeeder::class,
        WbsSeeder::class,
        WorkflowSeeder::class,
        ReportSeeder::class,
        WorkplaceSeeder::class,
        NotesSeeder::class,
    ];

    /** A row in any of these means the workspace is in use. */
    private const IN_USE_TABLES = [
        'companies', 'contacts', 'leads', 'deals', 'projects', 'tasks', 'departments', 'employees', 'timesheets',
        'ticket_categories', 'tickets', 'invoices', 'leave_types', 'holidays', 'attendance_records', 'kb_categories',
        'kb_articles', 'goals', 'review_cycles', 'requisitions', 'candidates', 'learning_items', 'job_roles',
        'pay_components', 'payroll_runs', 'wbs_plans', 'workflow_definitions', 'report_definitions',
        'custom_field_definitions', 'assets', 'announcements', 'workplace_policies', 'expense_reports',
        'sprints', 'project_requests', 'notes',
    ];

    public function run(CurrentTenant $current): void
    {
        if (app()->isProduction()) {
            $this->command?->warn('Sample data is never added in production.');

            return;
        }

        $tenant = Tenant::where('slug', config('seed.tenant.slug'))->first();
        $owner = $tenant ? $this->owner($tenant) : null;
        if (! $owner) {
            $this->command?->warn('Sample data needs a workspace with an owner account. Run: php artisan crm:setup');

            return;
        }

        foreach (self::IN_USE_TABLES as $table) {
            if (DB::table($table)->where('tenant_id', $tenant->id)->exists()) {
                $this->command?->warn("Workspace '{$tenant->slug}' already has records ({$table}): sample data was not added.");

                return;
            }
        }

        $previous = $current->get();
        $current->set($tenant);
        try {
            DB::transaction(function () use ($tenant, $owner) {
                $world = new DemoWorld($tenant, $owner);
                Model::unguarded(function () use ($world) {
                    foreach (self::MODULES as $module) {
                        $this->callWith($module, ['world' => $world]);
                    }
                });
            });
        } finally {
            $current->set($previous);
        }

        $this->command?->info("Sample data added to workspace '{$tenant->slug}'.");
    }

    private function owner(Tenant $tenant): ?User
    {
        return User::query()
            ->join('user_roles', 'user_roles.user_id', '=', 'users.id')
            ->join('roles', 'roles.id', '=', 'user_roles.role_id')
            ->where('user_roles.tenant_id', $tenant->id)
            ->where('roles.slug', 'owner')
            ->orderBy('users.created_at')
            ->select('users.*')
            ->first();
    }
}
