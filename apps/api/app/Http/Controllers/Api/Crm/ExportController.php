<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\CustomFieldDefinition;
use App\Support\ApiResponse;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * GET crm/{leads|contacts|companies}/export: the records matching the list's
 * current filters as a CSV download (ported from crm-service's exportCsv).
 *
 * Headers use the import's field names, so an exported file can be edited
 * and imported back. Each live custom field gets a column too. Cells that a
 * spreadsheet would run as a formula (= + - @) are prefixed with a quote.
 *
 * The Node version queued exports over 5,000 rows as a background job; here
 * up to 20,000 rows are written in one response and more are refused with a
 * request to narrow the filters.
 */
class ExportController extends CrmController
{
    private const MAX_ROWS = 20000;

    private const LIST = ['lead' => LeadController::class, 'contact' => ContactController::class, 'company' => CompanyController::class];

    private const FILE = ['lead' => 'leads', 'contact' => 'contacts', 'company' => 'companies'];

    public function export(Request $request, string $entity): Response
    {
        $query = app(self::LIST[$entity])->filtered($request);
        $count = (clone $query)->count();
        if ($count > self::MAX_ROWS) {
            return ApiResponse::error(
                number_format($count).' records match. Narrow the filters to '.number_format(self::MAX_ROWS).' or fewer and export again.',
                422,
                'TOO_MANY_ROWS',
            );
        }

        $columns = $this->columns($entity);
        $custom = CustomFieldDefinition::where('entity', $entity)->where('archived', false)->orderBy('sort_order')->orderBy('label')->get();

        $out = fopen('php://temp', 'r+');
        fwrite($out, "\xEF\xBB\xBF");
        $this->line($out, [...array_keys($columns), ...$custom->map(fn ($d) => $d->label ?: $d->key)->all()]);
        foreach ($query->orderByDesc('created_at')->orderByDesc('id')->lazy(1000) as $record) {
            $cells = array_map(fn (callable $value) => $value($record), array_values($columns));
            $values = $record->custom_fields ?? [];
            foreach ($custom as $def) {
                $cells[] = self::text($values[$def->key] ?? null);
            }
            $this->line($out, $cells);
        }
        rewind($out);
        $csv = stream_get_contents($out);
        fclose($out);

        $this->audit->record('crm', 'crm.'.$entity, null, 'EXPORT', [
            'rows' => $count,
            'filters' => array_keys(array_filter($request->only(['status', 'source', 'search', 'companyId', 'industry']))),
        ]);

        $filename = self::FILE[$entity].'-'.now()->format('Y-m-d').'.csv';

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            'Cache-Control' => 'no-store',
        ]);
    }

    /** @return array<string, callable(Model): string> header => cell */
    private function columns(string $entity): array
    {
        $created = fn (Model $m) => $m->created_at?->format('Y-m-d') ?? '';
        $status = fn (Model $m) => ucfirst(strtolower(str_replace('_', ' ', (string) $m->status)));
        $tags = fn (Model $m) => implode('; ', $m->tags ?? []);
        $owner = fn (Model $m) => (string) $m->owner_name;

        return match ($entity) {
            'lead' => [
                'Name' => fn ($m) => (string) $m->name,
                'Company' => fn ($m) => (string) $m->company,
                'Title' => fn ($m) => (string) $m->title,
                'Email' => fn ($m) => (string) $m->email,
                'Phone' => fn ($m) => (string) $m->phone,
                'Status' => $status,
                'Source' => fn ($m) => (string) $m->source,
                'Owner' => $owner,
                'Score' => fn ($m) => (string) ($m->score ?? ''),
                'Value' => fn ($m) => self::money($m->value_cents),
                'Currency' => fn ($m) => $m->value_cents === null ? '' : (string) $m->currency,
                'Tags' => $tags,
                'Created' => $created,
            ],
            'contact' => [
                'First name' => fn ($m) => (string) $m->first_name,
                'Last name' => fn ($m) => (string) $m->last_name,
                'Full name' => fn ($m) => (string) $m->name,
                'Email' => fn ($m) => (string) $m->email,
                'Phone' => fn ($m) => (string) $m->phone,
                'Title' => fn ($m) => (string) $m->title,
                'Company' => fn ($m) => (string) $m->company,
                'Owner' => $owner,
                'Status' => $status,
                'Tags' => $tags,
                'Created' => $created,
            ],
            'company' => [
                'Name' => fn ($m) => (string) $m->name,
                'Domain' => fn ($m) => (string) $m->domain,
                'Website' => fn ($m) => (string) $m->website,
                'Industry' => fn ($m) => (string) $m->industry,
                'Size' => fn ($m) => (string) $m->size,
                'Location' => fn ($m) => (string) $m->location,
                'Owner' => $owner,
                'Status' => $status,
                'Annual revenue' => fn ($m) => self::money($m->annual_revenue_cents),
                'Currency' => fn ($m) => $m->annual_revenue_cents === null ? '' : (string) $m->currency,
                'Tags' => $tags,
                'Created' => $created,
            ],
        };
    }

    /** Integer cents as "1250.50", without going through a float. */
    private static function money(?int $cents): string
    {
        if ($cents === null) {
            return '';
        }
        $sign = $cents < 0 ? '-' : '';
        $abs = abs($cents);

        return $sign.intdiv($abs, 100).'.'.str_pad((string) ($abs % 100), 2, '0', STR_PAD_LEFT);
    }

    private static function text(mixed $value): string
    {
        return match (true) {
            $value === null => '',
            is_bool($value) => $value ? 'Yes' : 'No',
            is_array($value) => implode('; ', array_map('strval', $value)),
            default => (string) $value,
        };
    }

    /**
     * @param  resource  $out
     * @param  list<string>  $cells
     */
    private function line($out, array $cells): void
    {
        // Phone numbers and signed amounts ("+91 98…", "-12.50") are left alone: they can't run as formulas.
        $safe = array_map(
            fn (string $cell) => preg_match('/^[=+\-@\t\r]/', $cell) && ! preg_match('/^[+\-]?[\d\s().\-]+$/', $cell) ? "'".$cell : $cell,
            $cells,
        );
        fputcsv($out, $safe, ',', '"', '', "\r\n");
    }
}
