<?php

/*
 * What `php artisan db:seed` creates. `php artisan crm:setup` asks for these
 * and overrides them for the one run, so nothing has to be stored in .env.
 */
return [
    'tenant' => [
        'slug' => env('SEED_TENANT_SLUG') ?: 'default',
        'name' => env('SEED_TENANT_NAME') ?: 'Default Workspace',
    ],

    // The owner account is created only when email AND password are both set.
    'admin' => [
        'name' => env('SEED_ADMIN_NAME') ?: 'Workspace Owner',
        'email' => env('SEED_ADMIN_EMAIL'),
        'password' => env('SEED_ADMIN_PASSWORD'),
    ],
];
