<?php

namespace App\Authorization;

/**
 * Ported from apps/web/src/server/authorization/permission-matcher.ts.
 *
 * A granted key satisfies a requested key when they are identical, the grant
 * is the global wildcard `*`, or the grant is a trailing wildcard whose prefix
 * covers the request on a dot-segment boundary (`crm.lead.*` matches
 * `crm.lead.create` but never `crm.leads.create`).
 */
final class PermissionMatcher
{
    public static function matches(string $granted, string $requested): bool
    {
        if ($granted === $requested || $granted === '*') {
            return true;
        }

        if (str_ends_with($granted, '.*')) {
            $prefix = substr($granted, 0, -2);

            return $requested === $prefix || str_starts_with($requested, $prefix.'.');
        }

        return false;
    }

    /**
     * @param  iterable<string>  $grantedKeys
     */
    public static function any(iterable $grantedKeys, string $requested): bool
    {
        foreach ($grantedKeys as $granted) {
            if (self::matches($granted, $requested)) {
                return true;
            }
        }

        return false;
    }
}
