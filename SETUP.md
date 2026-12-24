# Set up the CRM on a new computer

The CRM has two parts: the **API** (`apps/api`, Laravel + MySQL) and the **web app** (`apps/web`, Next.js).

## You need

- PHP 8.3 or newer and [Composer](https://getcomposer.org)
- MySQL or MariaDB (XAMPP is fine: start **MySQL** in its control panel)
- Node.js 20 or newer

## 1. The API

```sh
cd apps/api
composer setup
```

This installs the packages and creates `apps/api/.env`. Open that file and check the `DB_` lines: XAMPP works as it is; otherwise fill in your MySQL user and password. Then:

```sh
php artisan crm:setup
```

It creates the database and all tables, asks for your workspace name, email and a password, and offers to add sample data to every module. It is safe to run again: it never deletes or overwrites anything.

Start the API and leave it running:

```sh
php artisan serve
```

## 2. The web app

In a second terminal, from the top folder of the project:

```sh
npm install
npm run db:generate
```

Copy `apps/web/.env.local.example` to `apps/web/.env.local`, then:

```sh
npm run web:build
npm run web:dev
```

Open <http://localhost:3500/portal/login> and sign in with the workspace, email and password you chose.

## About the sample data

- Every company, person and amount is invented, and all e-mail addresses end in `.test`.
- The sample colleagues have random passwords, so nobody can sign in as them.
- It is only added to an empty workspace, and never when `APP_ENV=production`.
- To add it later: `php artisan crm:setup --demo`.
- Each module has its own seeder in `apps/api/database/seeders/Demo`.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Connection refused / access denied | Start MySQL, and check the `DB_` lines in `apps/api/.env` |
| `could not find driver` | Switch on `extension=pdo_mysql` in your `php.ini` |
| The web app says it cannot reach the server | Is `php artisan serve` running? Does `LARAVEL_API_URL` in `apps/web/.env.local` match it? |
| The AI assistant says it is not set up | Optional: set `ANTHROPIC_API_KEY` in `apps/api/.env` |

The tenant administration pages (branding, domains, features, subscriptions) still use the older Postgres database (`packages/db`, `DATABASE_URL`). Everything else works without it.
