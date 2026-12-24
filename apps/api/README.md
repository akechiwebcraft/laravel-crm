# Akechi CRM API

Laravel API for the CRM (MySQL, Sanctum tokens, one database for all workspaces).

Setting up on a new computer: see [SETUP.md](../../SETUP.md).

| Command | What it does |
| --- | --- |
| `composer setup` | Installs packages and creates `.env` |
| `php artisan crm:setup` | Creates the database, tables, workspace and admin account; offers sample data |
| `php artisan serve` | Runs the API on http://localhost:8000 |
| `php artisan test` | Runs the tests (in-memory database, yours is not touched) |
