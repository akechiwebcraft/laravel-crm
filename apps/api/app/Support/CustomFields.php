<?php

namespace App\Support;

use App\Models\CustomFieldDefinition;
use Illuminate\Validation\ValidationException;

/**
 * Validates a record's custom field values against the workspace's
 * definitions (metadata-service's FieldDefinition, enforced on write).
 *
 * Unknown keys are refused, values are typed, required fields must be
 * filled. Values of archived fields are kept untouched: archiving hides a
 * field, it does not erase what people entered.
 */
final class CustomFields
{
    /**
     * @param  array<string, mixed>|null  $input  the request's customFields (null = not sent)
     * @param  array<string, mixed>  $existing  the record's stored values
     * @return array<string, mixed>|null the values to store, or null to leave the column alone
     */
    public static function apply(string $entity, ?array $input, array $existing, bool $creating): ?array
    {
        $defs = CustomFieldDefinition::where('entity', $entity)->get()->keyBy('key');
        if ($input === null && ! $creating) {
            return null;
        }
        $input ??= [];
        $errors = [];
        $out = $existing;

        foreach ($input as $key => $value) {
            $def = $defs[$key] ?? null;
            if (! $def || $def->archived) {
                $errors["customFields.{$key}"] = 'There is no such field.';

                continue;
            }
            if ($value === null || $value === '' || $value === []) {
                unset($out[$key]);

                continue;
            }
            [$clean, $error] = self::clean($def, $value);
            if ($error) {
                $errors["customFields.{$key}"] = "{$def->label} {$error}";
            } else {
                $out[$key] = $clean;
            }
        }
        foreach ($defs as $def) {
            if ($def->required && ! $def->archived && ! array_key_exists($def->key, $out) && ! isset($errors["customFields.{$def->key}"])) {
                $errors["customFields.{$def->key}"] = "{$def->label} is required.";
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $out;
    }

    /** @return array{0: mixed, 1: ?string} */
    private static function clean(CustomFieldDefinition $def, mixed $v): array
    {
        $options = array_column($def->options ?? [], 'value');

        return match ($def->type) {
            'text' => is_scalar($v) && mb_strlen((string) $v) <= 500 ? [trim((string) $v), null] : [null, 'must be text of at most 500 characters.'],
            'textarea' => is_scalar($v) && mb_strlen((string) $v) <= 5000 ? [(string) $v, null] : [null, 'must be text of at most 5,000 characters.'],
            'number' => is_numeric($v) ? [$v + 0, null] : [null, 'must be a number.'],
            'date' => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) ? [$v, null] : [null, 'must be a date.'],
            'boolean' => is_bool($v) || in_array($v, ['true', 'false', 0, 1, '0', '1'], true) ? [filter_var($v, FILTER_VALIDATE_BOOLEAN), null] : [null, 'must be yes or no.'],
            'email' => is_string($v) && filter_var($v, FILTER_VALIDATE_EMAIL) ? [strtolower($v), null] : [null, 'must be an email address.'],
            'url' => is_string($v) && filter_var($v, FILTER_VALIDATE_URL) && preg_match('#^https?://#i', $v) ? [$v, null] : [null, 'must be a web address starting with http(s)://.'],
            'select' => is_string($v) && in_array($v, $options, true) ? [$v, null] : [null, 'must be one of the listed options.'],
            'multiselect' => is_array($v) && array_diff($v, $options) === [] ? [array_values(array_unique($v)), null] : [null, 'must only use the listed options.'],
            default => [null, 'has an unknown type.'],
        };
    }
}
