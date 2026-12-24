<?php

namespace App\Database;

use Illuminate\Database\Schema\Blueprint;

/**
 * Blueprint whose generated index/foreign-key names always fit the database.
 *
 * Laravel names an index "<table>_<columns>_<type>", which for wide composite
 * indexes can exceed MySQL/MariaDB's 64-character limit (error 1059) and
 * Postgres's 63 (silently truncated there). Names over 63 characters are
 * shortened to a stable prefix plus a hash of the full name, so the same
 * migration produces the same name on every database, and down() still finds it.
 */
class ShortIndexBlueprint extends Blueprint
{
    private const MAX = 63;

    protected function createIndexName($type, array $columns)
    {
        $name = parent::createIndexName($type, $columns);

        if (strlen($name) <= self::MAX) {
            return $name;
        }

        return substr($name, 0, self::MAX - 9).'_'.substr(md5($name), 0, 8);
    }
}
