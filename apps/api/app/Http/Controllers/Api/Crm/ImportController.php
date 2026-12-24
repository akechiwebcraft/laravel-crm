<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\Company;
use App\Models\Contact;
use App\Models\ImportJob;
use App\Models\Lead;
use App\Support\ApiResponse;
use App\Support\CsvTable;
use App\Support\CustomFields;
use App\Tenancy\CurrentTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * CSV import of leads, contacts and companies (ported from crm-service's
 * import module, doc 18): upload → map columns → dry run → commit.
 *
 * The Node version staged every row in an import_rows table between steps.
 * Here the browser keeps the file and sends it with each step, so nothing is
 * stored until the commit, which writes one ImportJob row as the record of the
 * run. Each row is checked against the same validation rules as the create
 * form, so an import and the form reject exactly the same input.
 *
 * Rows are matched against existing records on email (leads, contacts) or
 * name (companies); a match is skipped or updated, as the caller chooses.
 */
class ImportController extends CrmController
{
    private const MAX_BYTES = 2 * 1024 * 1024;

    private const MAX_ERRORS = 500;

    /**
     * Target fields. kind: text (default) | upper | int | money | tags.
     * `to` is the create-payload key when it differs from `key`.
     */
    private const FIELDS = [
        'lead' => [
            ['key' => 'name', 'label' => 'Name', 'aliases' => ['full name', 'lead name', 'contact name', 'contact']],
            ['key' => 'company', 'label' => 'Company', 'aliases' => ['company name', 'account', 'organization', 'organisation', 'business']],
            ['key' => 'title', 'label' => 'Title', 'aliases' => ['job title', 'position', 'designation', 'role']],
            ['key' => 'email', 'label' => 'Email', 'aliases' => ['e mail', 'email address', 'work email', 'mail']],
            ['key' => 'phone', 'label' => 'Phone', 'aliases' => ['phone number', 'telephone', 'mobile', 'mobile number', 'contact number']],
            ['key' => 'status', 'label' => 'Status', 'kind' => 'upper', 'aliases' => ['lead status', 'stage']],
            ['key' => 'source', 'label' => 'Source', 'aliases' => ['lead source', 'origin', 'channel']],
            ['key' => 'ownerName', 'label' => 'Owner', 'aliases' => ['owner name', 'lead owner', 'assigned to', 'sales rep']],
            ['key' => 'score', 'label' => 'Score', 'kind' => 'int', 'aliases' => ['lead score', 'rating']],
            ['key' => 'value', 'label' => 'Value', 'kind' => 'money', 'to' => 'valueCents', 'aliases' => ['deal value', 'amount', 'estimated value']],
            ['key' => 'currency', 'label' => 'Currency', 'kind' => 'upper', 'aliases' => ['ccy']],
            ['key' => 'tags', 'label' => 'Tags', 'kind' => 'tags', 'aliases' => ['tag', 'labels']],
        ],
        'contact' => [
            ['key' => 'firstName', 'label' => 'First name', 'aliases' => ['first', 'given name', 'forename']],
            ['key' => 'lastName', 'label' => 'Last name', 'aliases' => ['last', 'surname', 'family name']],
            ['key' => 'name', 'label' => 'Full name', 'aliases' => ['name', 'contact name', 'display name']],
            ['key' => 'email', 'label' => 'Email', 'aliases' => ['e mail', 'email address', 'work email', 'mail']],
            ['key' => 'phone', 'label' => 'Phone', 'aliases' => ['phone number', 'telephone', 'mobile', 'mobile number']],
            ['key' => 'title', 'label' => 'Title', 'aliases' => ['job title', 'position', 'designation', 'role']],
            ['key' => 'company', 'label' => 'Company', 'aliases' => ['company name', 'account', 'organization', 'organisation']],
            ['key' => 'ownerName', 'label' => 'Owner', 'aliases' => ['owner name', 'contact owner', 'assigned to']],
            ['key' => 'status', 'label' => 'Status', 'kind' => 'upper', 'aliases' => ['contact status']],
            ['key' => 'tags', 'label' => 'Tags', 'kind' => 'tags', 'aliases' => ['tag', 'labels']],
        ],
        'company' => [
            ['key' => 'name', 'label' => 'Name', 'aliases' => ['company', 'company name', 'account', 'account name', 'organization', 'organisation']],
            ['key' => 'domain', 'label' => 'Domain', 'aliases' => ['email domain']],
            ['key' => 'website', 'label' => 'Website', 'aliases' => ['url', 'web', 'site', 'homepage']],
            ['key' => 'industry', 'label' => 'Industry', 'aliases' => ['sector', 'vertical']],
            ['key' => 'size', 'label' => 'Size', 'aliases' => ['company size', 'employees', 'headcount']],
            ['key' => 'location', 'label' => 'Location', 'aliases' => ['city', 'country', 'address', 'hq']],
            ['key' => 'ownerName', 'label' => 'Owner', 'aliases' => ['owner name', 'account owner', 'assigned to']],
            ['key' => 'status', 'label' => 'Status', 'kind' => 'upper', 'aliases' => ['company status', 'type']],
            ['key' => 'annualRevenue', 'label' => 'Annual revenue', 'kind' => 'money', 'to' => 'annualRevenueCents', 'aliases' => ['revenue', 'arr', 'turnover']],
            ['key' => 'currency', 'label' => 'Currency', 'kind' => 'upper', 'aliases' => ['ccy']],
            ['key' => 'tags', 'label' => 'Tags', 'kind' => 'tags', 'aliases' => ['tag', 'labels']],
        ],
    ];

    /** Each group needs at least one of its fields mapped. */
    private const REQUIRED = [
        'lead' => [['name']],
        'contact' => [['firstName', 'lastName', 'name']],
        'company' => [['name']],
    ];

    /** [payload key, column] rows are matched on. */
    private const DEDUPE = [
        'lead' => ['email', 'email'],
        'contact' => ['email', 'email'],
        'company' => ['name', 'name'],
    ];

    private const MODELS = ['lead' => Lead::class, 'contact' => Contact::class, 'company' => Company::class];

    private const CONTROLLERS = ['lead' => LeadController::class, 'contact' => ContactController::class, 'company' => CompanyController::class];

    /** POST crm/{entities}/import/preview: headers, a suggested mapping and the first rows. */
    public function preview(Request $request, string $entity): JsonResponse
    {
        $data = $request->validate($this->fileRules());
        $table = CsvTable::parse($data['content']);
        [$mapping, $remembered] = $this->suggestMapping($entity, $table->headers);

        return ApiResponse::ok([
            'entity' => $entity,
            'fields' => $this->fieldList($entity),
            'dedupeField' => $this->label($entity, self::DEDUPE[$entity][0]),
            'headers' => $table->headers,
            'mapping' => $mapping,
            'remembered' => $remembered,
            'sample' => array_map(fn (array $row) => $row['cells'], array_slice($table->rows, 0, 5)),
            'totalRows' => count($table->rows),
            'duplicatesInFile' => $table->duplicates,
        ]);
    }

    /** POST crm/{entities}/import/validate: what a commit would do, without writing anything. */
    public function dryRun(Request $request, string $entity): JsonResponse
    {
        return ApiResponse::ok($this->run($request, $entity, commit: false), 'Checked');
    }

    /** POST crm/{entities}/import/commit */
    public function commit(Request $request, string $entity): JsonResponse
    {
        return ApiResponse::ok($this->run($request, $entity, commit: true), 'Imported');
    }

    /** GET crm/{entities}/import/jobs: the latest imports of this record type. */
    public function index(string $entity): JsonResponse
    {
        $jobs = ImportJob::query()
            ->where('entity', $entity)
            ->with('author:id,name')
            ->latest()
            ->orderByDesc('id')
            ->limit(20)
            ->get()
            ->map(fn (ImportJob $job) => $this->present($job, withErrors: false));

        return ApiResponse::ok($jobs->values());
    }

    /** GET crm/{entities}/import/jobs/{id}: one import, with its row errors. */
    public function show(Request $request): JsonResponse
    {
        // Read by name: Laravel passes route parameters to the method by position.
        $entity = (string) $request->route('entity');
        $id = (string) $request->route('id');
        $job = ImportJob::where('entity', $entity)->with('author:id,name')->findOrFail($id);

        return ApiResponse::ok($this->present($job, withErrors: true));
    }

    /** @return array<string, mixed> */
    private function run(Request $request, string $entity, bool $commit): array
    {
        $data = $request->validate($this->fileRules() + [
            'mapping' => ['required', 'array', 'max:200'],
            'mapping.*.column' => ['required', 'string', 'max:200'],
            'mapping.*.field' => ['nullable', 'string', 'max:60'],
            'dedupe' => ['required', Rule::in(['skip', 'update'])],
        ]);
        $table = CsvTable::parse($data['content']);
        $mapping = $this->checkMapping($entity, $table->headers, $data['mapping']);

        $controller = app(self::CONTROLLERS[$entity]);
        $rules = $entity === 'contact'
            ? $controller->rules(app(CurrentTenant::class), true)
            : $controller->rules(true);
        $attributes = [];
        foreach (self::FIELDS[$entity] as $field) {
            $attributes[$field['to'] ?? $field['key']] = $field['label'];
        }

        [$dedupeKey, $dedupeColumn] = self::DEDUPE[$entity];
        $existing = $this->existingKeys($entity, $dedupeColumn, $table->rows, $mapping, $dedupeKey);
        $userId = $request->user()->id;

        $counts = ['created' => 0, 'updated' => 0, 'skipped' => 0, 'invalid' => 0, 'failed' => 0];
        $errors = [];
        $addErrors = function (int $line, array $messages) use (&$errors): void {
            foreach ($messages as $field => $list) {
                foreach ((array) $list as $message) {
                    if (count($errors) < self::MAX_ERRORS) {
                        $errors[] = ['line' => $line, 'field' => $field, 'message' => $message];
                    }
                }
            }
        };

        foreach ($table->rows as $row) {
            [$payload, $cellErrors] = $this->payload($entity, $row['cells'], $mapping);
            $validator = Validator::make($payload, $rules, [], $attributes);
            $messages = $cellErrors;
            if ($validator->fails()) {
                foreach ($validator->errors()->messages() as $key => $list) {
                    $messages[$attributes[$key] ?? $key] = $list;
                }
            }
            if ($messages !== []) {
                $counts['invalid']++;
                $addErrors($row['line'], $messages);

                continue;
            }
            $valid = $validator->validated();

            $key = isset($valid[$dedupeKey]) ? mb_strtolower((string) $valid[$dedupeKey]) : null;
            $matchId = $key !== null ? ($existing[$key] ?? null) : null;

            if ($matchId !== null && $data['dedupe'] === 'skip') {
                $counts['skipped']++;

                continue;
            }

            try {
                if ($matchId !== null) {
                    if ($commit) {
                        DB::transaction(fn () => $this->updateRecord($entity, $matchId, $valid, $controller));
                    }
                    $counts['updated']++;

                    continue;
                }

                // Required custom fields are checked here too, so the dry run catches them.
                $custom = CustomFields::apply($entity, null, [], true);
                if ($commit) {
                    $id = DB::transaction(fn () => $this->createRecord($entity, $valid, $custom, $controller, $userId));
                    if ($key !== null) {
                        $existing[$key] = $id;
                    }
                } elseif ($key !== null) {
                    // A later row with the same email/name in this file matches this one.
                    $existing[$key] = 'pending';
                }
                $counts['created']++;
            } catch (ValidationException $e) {
                $counts[$commit ? 'failed' : 'invalid']++;
                $addErrors($row['line'], $e->errors());
            } catch (\Throwable $e) {
                report($e);
                $counts['failed']++;
                $addErrors($row['line'], ['Row' => ['This row could not be saved.']]);
            }
        }

        $result = [
            'total' => count($table->rows),
            'duplicatesInFile' => $table->duplicates,
            'created' => $counts['created'],
            'updated' => $counts['updated'],
            'skipped' => $counts['skipped'],
            'invalid' => $counts['invalid'],
            'failed' => $counts['failed'],
            'errors' => $errors,
            'errorsTruncated' => count($errors) >= self::MAX_ERRORS,
        ];

        if ($commit) {
            $job = ImportJob::create([
                'entity' => $entity,
                'filename' => $data['filename'] ?? null,
                'dedupe' => $data['dedupe'],
                'mapping' => $mapping,
                'total_rows' => count($table->rows),
                'created_count' => $counts['created'],
                'updated_count' => $counts['updated'],
                'skipped_count' => $counts['skipped'],
                'failed_count' => $counts['invalid'] + $counts['failed'],
                'errors' => $errors,
                'created_by' => $userId,
            ]);
            $this->audit->record('crm', 'crm.'.$entity, $job->id, 'IMPORT', [
                'importJobId' => $job->id,
                'created' => $counts['created'],
                'updated' => $counts['updated'],
                'skipped' => $counts['skipped'],
                'failed' => $counts['invalid'] + $counts['failed'],
            ]);
            $result['jobId'] = $job->id;
        }

        return $result;
    }

    /** @param  array<string, mixed>  $valid */
    private function createRecord(string $entity, array $valid, ?array $custom, object $controller, string $userId): string
    {
        $columns = $this->toColumns($valid, $controller::FIELDS);
        $columns['custom_fields'] = $custom;
        $model = (self::MODELS[$entity])::create($columns + ['created_by' => $userId]);

        return $model->id;
    }

    /** @param  array<string, mixed>  $valid */
    private function updateRecord(string $entity, string $id, array $valid, object $controller): void
    {
        /** @var Model $model */
        $model = (self::MODELS[$entity])::findOrFail($id);
        $columns = $this->toColumns($valid, $controller::FIELDS);
        // The matched key stays as it is: "acme corp" in a file must not rename "Acme Corp".
        unset($columns['custom_fields'], $columns[self::DEDUPE[$entity][1]]);
        $model->update($columns);
    }

    /**
     * Existing records' dedupe keys (lower-cased) => id, for the keys in this file.
     *
     * @param  list<array{line: int, cells: array<string, string>}>  $rows
     * @param  array<string, string>  $mapping
     * @return array<string, string>
     */
    private function existingKeys(string $entity, string $column, array $rows, array $mapping, string $dedupeKey): array
    {
        $header = array_search($dedupeKey, $mapping, true);
        if ($header === false) {
            return [];
        }
        $keys = [];
        foreach ($rows as $row) {
            $value = mb_strtolower(trim($row['cells'][$header] ?? ''));
            if ($value !== '') {
                $keys[$value] = true;
            }
        }

        $found = [];
        foreach (array_chunk(array_keys($keys), 500) as $chunk) {
            (self::MODELS[$entity])::query()
                ->whereIn(DB::raw("LOWER({$column})"), $chunk)
                ->orderBy('created_at')
                ->get(['id', $column])
                ->each(function (Model $model) use (&$found, $column) {
                    $found[mb_strtolower((string) $model->{$column})] ??= $model->id;
                });
        }

        return $found;
    }

    /**
     * One CSV row as a create payload, plus errors for cells that could not be read.
     *
     * @param  array<string, string>  $cells
     * @param  array<string, string>  $mapping  header => field key
     * @return array{0: array<string, mixed>, 1: array<string, list<string>>}
     */
    private function payload(string $entity, array $cells, array $mapping): array
    {
        $payload = [];
        $errors = [];
        foreach ($mapping as $header => $key) {
            $field = $this->field($entity, $key);
            $value = trim($cells[$header] ?? '');
            if ($value === '') {
                continue;
            }
            $target = $field['to'] ?? $key;
            switch ($field['kind'] ?? 'text') {
                case 'upper':
                    $payload[$target] = strtoupper(preg_replace('/[\s-]+/', '_', $value));
                    break;
                case 'int':
                    $payload[$target] = preg_match('/^-?\d+$/', $value) ? (int) $value : $value;
                    break;
                case 'money':
                    $clean = preg_replace('/[^\d.\-]/', '', $value);
                    if ($clean === '' || ! is_numeric($clean)) {
                        $errors[$field['label']] = ['"'.$value.'" is not a number.'];
                    } else {
                        $payload[$target] = (int) round(((float) $clean) * 100);
                    }
                    break;
                case 'tags':
                    $tags = array_values(array_unique(array_filter(array_map('trim', preg_split('/[;,|]/', $value)))));
                    $payload[$target] = $tags;
                    break;
                default:
                    $payload[$target] = $value;
            }
        }

        return [$payload, $errors];
    }

    /**
     * @param  list<string>  $headers
     * @param  list<array{column: string, field?: string|null}>  $list
     * @return array<string, string> header => field key
     */
    private function checkMapping(string $entity, array $headers, array $list): array
    {
        $keys = array_column(self::FIELDS[$entity], 'key');
        $mapping = [];
        $used = [];
        foreach ($list as $item) {
            $field = $item['field'] ?? null;
            if ($field === null || $field === '') {
                continue;
            }
            if (! in_array($item['column'], $headers, true)) {
                throw ValidationException::withMessages(['mapping' => "The file has no column \"{$item['column']}\"."]);
            }
            if (! in_array($field, $keys, true)) {
                throw ValidationException::withMessages(['mapping' => "\"{$field}\" is not a field you can import into."]);
            }
            if (isset($used[$field])) {
                throw ValidationException::withMessages(['mapping' => $this->label($entity, $field).' is mapped from two columns. Pick one.']);
            }
            $used[$field] = true;
            $mapping[$item['column']] = $field;
        }

        foreach (self::REQUIRED[$entity] as $group) {
            if (array_intersect($group, array_keys($used)) === []) {
                $labels = array_map(fn ($key) => $this->label($entity, $key), $group);
                throw ValidationException::withMessages(['mapping' => 'Map a column to '.implode(' or ', $labels).'.']);
            }
        }

        return $mapping;
    }

    /**
     * The last committed mapping for this record type where it still fits the
     * file's columns, otherwise a guess from header names and common aliases.
     *
     * @param  list<string>  $headers
     * @return array{0: list<array{column: string, field: string|null}>, 1: bool}
     */
    private function suggestMapping(string $entity, array $headers): array
    {
        $keys = array_column(self::FIELDS[$entity], 'key');
        $last = ImportJob::where('entity', $entity)->latest()->orderByDesc('id')->first();
        $remembered = is_array($last?->mapping) ? $last->mapping : [];

        $used = [];
        $mapping = [];
        $fromMemory = false;
        foreach ($headers as $header) {
            $field = null;
            $candidate = $remembered[$header] ?? null;
            if (is_string($candidate) && in_array($candidate, $keys, true) && ! isset($used[$candidate])) {
                $field = $candidate;
                $fromMemory = true;
            } else {
                $guess = $this->guess($entity, $header);
                if ($guess !== null && ! isset($used[$guess])) {
                    $field = $guess;
                }
            }
            if ($field !== null) {
                $used[$field] = true;
            }
            $mapping[] = ['column' => $header, 'field' => $field];
        }

        return [$mapping, $fromMemory];
    }

    private function guess(string $entity, string $header): ?string
    {
        $norm = self::normalize($header);
        foreach (self::FIELDS[$entity] as $field) {
            $names = [
                self::normalize(preg_replace('/([a-z])([A-Z])/', '$1 $2', $field['key'])),
                self::normalize($field['label']),
                ...array_map(self::normalize(...), $field['aliases']),
            ];
            if (in_array($norm, $names, true)) {
                return $field['key'];
            }
        }

        return null;
    }

    private static function normalize(string $text): string
    {
        return trim(preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower($text)));
    }

    /** @return array<string, mixed> */
    private function field(string $entity, string $key): array
    {
        foreach (self::FIELDS[$entity] as $field) {
            if ($field['key'] === $key) {
                return $field;
            }
        }

        throw new \LogicException("Unknown import field {$key}");
    }

    private function label(string $entity, string $key): string
    {
        return $this->field($entity, $key)['label'];
    }

    /** @return list<array{key: string, label: string, required: bool}> */
    private function fieldList(string $entity): array
    {
        $required = array_merge(...array_filter(self::REQUIRED[$entity], fn ($group) => count($group) === 1));

        return array_map(fn (array $field) => [
            'key' => $field['key'],
            'label' => $field['label'],
            'required' => in_array($field['key'], $required, true),
        ], self::FIELDS[$entity]);
    }

    /** @return array<string, mixed> */
    private function fileRules(): array
    {
        return [
            'content' => ['required', 'string', 'max:'.self::MAX_BYTES],
            'filename' => ['nullable', 'string', 'max:255'],
        ];
    }

    /** @return array<string, mixed> */
    private function present(ImportJob $job, bool $withErrors): array
    {
        $out = [
            'id' => $job->id,
            'entity' => $job->entity,
            'filename' => $job->filename,
            'dedupe' => $job->dedupe,
            'total' => $job->total_rows,
            'created' => $job->created_count,
            'updated' => $job->updated_count,
            'skipped' => $job->skipped_count,
            'failed' => $job->failed_count,
            'author' => $job->author ? ['id' => $job->author->id, 'name' => $job->author->name] : null,
            'createdAt' => $job->created_at?->toIso8601String(),
        ];
        if ($withErrors) {
            $out['errors'] = $job->errors ?? [];
        }

        return $out;
    }
}
