<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\User;
use Database\Seeders\DemoDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** `php artisan crm:setup` and the sample data behind it. */
class SetupTest extends TestCase
{
    use RefreshDatabase;

    /** Filled by use of the app, not by the sample data. */
    private const NOT_SEEDED = [
        'assistant_conversations', 'assistant_messages', 'import_jobs', 'invitations', 'notification_mutes',
        'personal_access_tokens', 'search_queries', 'tenant_modules', 'user_permission_overrides',
    ];

    private function setUpWorkspace(string $extra = '--demo'): void
    {
        config(['seed.admin.password' => 'a-test-pass-123']);
        $this->artisan("crm:setup --workspace=\"Test Co\" --name=\"Asha Test\" --email=asha@example.test {$extra} --no-interaction")->assertSuccessful();
    }

    /** @return array<string, int> rows per tenant-owned table */
    private function counts(): array
    {
        $tenant = Tenant::where('slug', 'test-co')->value('id');
        $counts = [];
        foreach (DB::getSchemaBuilder()->getTableListing(schemaQualified: false) as $table) {
            if (DB::getSchemaBuilder()->hasColumn($table, 'tenant_id')) {
                $counts[$table] = DB::table($table)->where('tenant_id', $tenant)->count();
            }
        }

        return $counts;
    }

    public function test_it_fills_every_module_and_the_owner_can_sign_in(): void
    {
        $this->setUpWorkspace();

        $empty = array_keys(array_filter($this->counts(), fn (int $n) => $n === 0));
        $this->assertSame([], array_values(array_diff($empty, self::NOT_SEEDED)), 'Tables without sample data');
        $this->assertSame(3, DB::table('plans')->count());

        $this->postJson('/api/v1/auth/login', ['tenant' => 'test-co', 'email' => 'asha@example.test', 'password' => 'a-test-pass-123'])->assertOk();
    }

    public function test_a_second_run_changes_nothing(): void
    {
        $this->setUpWorkspace();
        $before = $this->counts();
        $users = User::count();

        $this->setUpWorkspace();

        $this->assertSame($before, $this->counts());
        $this->assertSame($users, User::count());
        $this->assertSame(1, Tenant::count());
    }

    public function test_sample_data_never_joins_real_records(): void
    {
        $this->setUpWorkspace('--no-demo');
        $tenant = Tenant::where('slug', 'test-co')->firstOrFail();
        DB::table('companies')->insert(['id' => fake()->uuid(), 'tenant_id' => $tenant->id, 'name' => 'A real customer', 'created_at' => now(), 'updated_at' => now()]);

        $this->artisan('crm:setup --demo --no-interaction')->assertSuccessful();

        $this->assertSame(1, DB::table('companies')->count());
        $this->assertSame(0, DB::table('employees')->count());
    }

    public function test_no_sample_data_in_production(): void
    {
        $this->setUpWorkspace('--no-demo');
        $this->app['env'] = 'production';
        $this->artisan('db:seed', ['--class' => DemoDataSeeder::class, '--force' => true])->assertSuccessful();
        $this->app['env'] = 'testing';

        $this->assertSame(0, DB::table('companies')->count());
    }

    public function test_there_is_no_default_password(): void
    {
        config(['seed.admin.password' => null]);
        $this->artisan('crm:setup --workspace="Test Co" --email=asha@example.test --no-interaction')->assertFailed();
        $this->assertSame(0, User::count());
    }

    /** Dates are relative to today, so weekends, month ends and New Year must all work. */
    #[DataProvider('awkwardDays')]
    public function test_sample_data_works_on_any_day(string $day): void
    {
        Carbon::setTestNow($day.' 08:00:00');
        $this->setUpWorkspace();

        $broken = DB::table('leave_requests')->get()->filter(fn ($r) => substr($r->start_date, 0, 4) !== substr($r->end_date, 0, 4) || $r->days_halves < 1);
        $this->assertCount(0, $broken, 'Leave requests stay in one year and have working days');
        $this->assertSame(0, DB::table('timesheets')->where('submitted_at', '>', now())->count());
        $this->assertSame(0, DB::table('invoices')->whereRaw('total_cents <> subtotal_cents - discount_cents + tax_cents')->count());
    }

    /** @return array<string, array{0: string}> */
    public static function awkwardDays(): array
    {
        return ['new year' => ['2027-01-01'], 'a monday' => ['2027-03-01'], 'a sunday, month end' => ['2027-02-28'], 'leap day' => ['2028-02-29'], 'christmas' => ['2026-12-25']];
    }
}
