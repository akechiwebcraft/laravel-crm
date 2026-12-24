<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

/**
 * Everything between "cloned the repo" and "signed in": application key,
 * database, tables, workspace, owner account and (if wanted) sample data.
 *
 * Safe to run again: it never drops or overwrites anything. The password is
 * asked for, never defaulted and never written to a file.
 */
class SetupCommand extends Command
{
    protected $signature = 'crm:setup
        {--workspace= : Workspace name, e.g. "Acme"}
        {--slug= : Workspace id used at sign-in, e.g. acme}
        {--name= : Your name}
        {--email= : Your sign-in email}
        {--demo : Add sample data to every module without asking}
        {--no-demo : Do not add sample data}';

    protected $description = 'Create the database, tables, workspace and admin account (and optional sample data)';

    public function handle(): int
    {
        if (! app()->runningUnitTests() && ! is_file(app()->environmentFilePath())) {
            copy(base_path('.env.example'), app()->environmentFilePath());
            $this->warn('Created .env from .env.example. Check the DB_ lines in it, then run this command again.');

            return self::FAILURE;
        }
        if (blank(config('app.key'))) {
            $this->call('key:generate', ['--force' => true]);
        }

        $database = DB::getDatabaseName();
        $this->components->info("Database: {$database}");
        try {
            // --force also creates the database when it does not exist yet.
            if ($this->call('migrate', ['--force' => true]) !== self::SUCCESS) {
                return self::FAILURE;
            }
        } catch (QueryException $e) {
            $this->error($e->getPrevious()?->getMessage() ?? $e->getMessage());
            $this->line('Could not use the database. Is MySQL running, and are DB_HOST, DB_PORT, DB_USERNAME and DB_PASSWORD right in .env?');

            return self::FAILURE;
        }

        $tenant = $this->existingWorkspace();
        if ($tenant) {
            $this->line("Workspace '{$tenant->slug}' already has an owner: keeping it.");
            config(['seed.tenant.slug' => $tenant->slug, 'seed.admin.email' => null, 'seed.admin.password' => null]);
        } elseif (! $this->askForAccount()) {
            return self::FAILURE;
        }

        $this->call('db:seed', ['--force' => true]);

        $demo = $this->option('demo')
            || (! $this->option('no-demo') && ! app()->isProduction() && $this->input->isInteractive() && $this->confirm('Add sample data to every module?', true));
        if ($demo) {
            $this->call('db:seed', ['--class' => 'Database\\Seeders\\DemoDataSeeder', '--force' => true]);
        }

        $this->newLine();
        $this->components->info('Setup finished.');
        $this->components->twoColumnDetail('Workspace', config('seed.tenant.slug'));
        if ($email = config('seed.admin.email')) {
            $this->components->twoColumnDetail('Email', $email);
        }
        $this->components->twoColumnDetail('Open the CRM at', config('app.frontend_url').' (once the web app is running)');

        return self::SUCCESS;
    }

    /** The workspace asked for (or, unasked, the first one) if it already has an owner. */
    private function existingWorkspace(): ?Tenant
    {
        $owned = Tenant::query()->whereIn('id', DB::table('user_roles')->join('roles', 'roles.id', '=', 'user_roles.role_id')->where('roles.slug', 'owner')->select('user_roles.tenant_id'));
        $slug = $this->option('slug');

        return $slug ? $owned->where('slug', $slug)->first() : $owned->orderBy('created_at')->first();
    }

    /** Fills config('seed') from options, .env or questions; false when something is missing or invalid. */
    private function askForAccount(): bool
    {
        // Without a terminal nothing is asked: the default stands, or the check below fails.
        $ask = fn (string $question, ?string $default = null) => $this->input->isInteractive() ? $this->ask($question, $default) : $default;

        $workspace = $this->option('workspace') ?: $ask('Workspace (company) name', config('seed.tenant.name'));
        $slug = $this->option('slug') ?: ($this->option('workspace') || $workspace !== config('seed.tenant.name') ? Str::slug($workspace) : config('seed.tenant.slug'));
        $name = $this->option('name') ?: $ask('Your name', config('seed.admin.name'));
        $email = strtolower(trim((string) ($this->option('email') ?: config('seed.admin.email') ?: $ask('Your sign-in email'))));

        $existing = User::where('email', $email)->exists();
        $password = config('seed.admin.password');
        if ($existing) {
            $this->line("{$email} already has an account: its password stays as it is.");
            $password = $password ?: Str::password(40); // ignored for an existing account
        } elseif (! $password && $this->input->isInteractive()) {
            $password = $this->secret('Choose a password (8 characters or more, letters and numbers)');
            if ($password !== null && $password !== $this->secret('Type it again')) {
                $this->error('The two passwords are not the same. Nothing was created; run the command again.');

                return false;
            }
        }

        $check = Validator::make(
            ['workspace' => $workspace, 'slug' => $slug, 'name' => $name, 'email' => $email, 'password' => $password],
            [
                'workspace' => ['required', 'string', 'max:120'],
                'slug' => ['required', 'string', 'max:60', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/'],
                'name' => ['required', 'string', 'max:120'],
                'email' => ['required', 'email', 'max:191'],
                'password' => ['required', 'string', 'max:128', Password::min(8)->letters()->numbers()],
            ],
        );
        if ($check->fails()) {
            foreach ($check->errors()->all() as $message) {
                $this->error($message);
            }
            $this->line('Nothing was created; run the command again. Without questions, give --email and set SEED_ADMIN_PASSWORD in .env.');

            return false;
        }

        config([
            'seed.tenant' => ['slug' => $slug, 'name' => $workspace],
            'seed.admin' => ['name' => $name, 'email' => $email, 'password' => $password],
        ]);

        return true;
    }
}
