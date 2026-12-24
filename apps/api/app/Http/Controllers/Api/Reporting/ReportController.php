<?php

namespace App\Http\Controllers\Api\Reporting;

use App\Http\Controllers\Api\ApiController;
use App\Models\ReportDefinition;
use App\Models\ReportPin;
use App\Support\ApiResponse;
use App\Support\ReportQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Saved reports, ad-hoc previews and the personal dashboard of pinned
 * reports (reporting-service).
 *
 * report.read lists and runs; report.manage builds. A personal report is
 * visible to its owner only; a shared one to the whole workspace. Every run
 * re-checks the dataset's permission, so sharing a report never shares data
 * the viewer could not already see.
 */
class ReportController extends ApiController
{
    public function datasets(): JsonResponse
    {
        $out = [];
        foreach (array_keys(ReportQuery::datasets()) as $key) {
            $d = ReportQuery::dataset($key);
            if (! $this->allows($d['permission'])) {
                continue;
            }
            $out[] = [
                'key' => $key, 'label' => $d['label'],
                'columns' => collect($d['columns'])->map(fn ($c, $k) => ['key' => $k, 'label' => $c[1], 'type' => $c[2], 'groupable' => $c[3], 'aggregatable' => $c[4], 'ops' => ReportQuery::OPS_BY_TYPE[$c[2]]])->values(),
            ];
        }

        return ApiResponse::ok($out);
    }

    public function index(Request $request): JsonResponse
    {
        $pinned = ReportPin::where('user_id', $request->user()->id)->pluck('report_id')->all();
        $reports = $this->visibleQuery($request)->orderBy('name')->get();

        return ApiResponse::ok($reports->map(fn (ReportDefinition $r) => $this->present($r, $request) + ['pinned' => in_array($r->id, $pinned, true)])->values());
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $r = $this->find($request, $id);

        return ApiResponse::ok($this->present($r, $request) + ['pinned' => ReportPin::where('user_id', $request->user()->id)->where('report_id', $r->id)->exists()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(false));
        $dataset = $this->datasetFor($data['dataset']);
        $r = ReportDefinition::create([
            'name' => trim($data['name']), 'description' => $data['description'] ?? null, 'dataset' => $dataset['key'],
            'definition' => ReportQuery::validate($dataset, $data['definition']), 'visibility' => strtoupper($data['visibility'] ?? 'personal'),
            'owner_id' => $request->user()->id, 'owner_name' => $request->user()->name,
        ]);
        $this->audit->record('reporting', 'report', $r->id, 'CREATE', ['dataset' => $r->dataset]);

        return ApiResponse::created($this->present($r, $request) + ['pinned' => false], 'Report saved');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $r = $this->find($request, $id);
        $this->assertOwner($request, $r);
        $this->assertNotStale($r, $request);
        $data = $request->validate($this->rules(true));
        $columns = $this->toColumns($data, ['name' => 'name', 'description' => 'description', 'visibility' => 'visibility']);
        if (array_key_exists('definition', $data)) {
            $columns['definition'] = ReportQuery::validate($this->datasetFor($r->dataset), $data['definition']);
        }
        $r->update($columns);
        if ($r->visibility === 'PERSONAL') {
            // Made private again: it leaves everyone else's dashboard.
            ReportPin::where('report_id', $r->id)->where('user_id', '!=', $r->owner_id)->delete();
        }
        $this->audit->record('reporting', 'report', $r->id, 'UPDATE', $this->auditMeta($request));

        return $this->show($request, $r->id);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $r = $this->find($request, $id);
        $this->assertOwner($request, $r);
        $r->delete();
        $this->audit->record('reporting', 'report', $r->id, 'DELETE');

        return ApiResponse::ok(null, 'Report deleted');
    }

    public function run(Request $request, string $id): JsonResponse
    {
        $r = $this->find($request, $id);
        $dataset = $this->datasetFor($r->dataset);
        $result = ReportQuery::run($dataset, ReportQuery::validate($dataset, $r->definition), $this->tenantId());
        $r->forceFill(['last_run_at' => now(), 'last_row_count' => $result['rowCount']])->saveQuietly();

        return ApiResponse::ok($result + ['chart' => $r->definition['chart'] ?? 'table', 'ranAt' => now()->toIso8601String()]);
    }

    /** Run an unsaved definition from the builder. */
    public function preview(Request $request): JsonResponse
    {
        $data = $request->validate(['dataset' => ['required', 'string'], 'definition' => ['required', 'array']]);
        $dataset = $this->datasetFor($data['dataset']);
        $def = ReportQuery::validate($dataset, $data['definition']);

        return ApiResponse::ok(ReportQuery::run($dataset, $def, $this->tenantId()) + ['chart' => $def['chart'], 'ranAt' => now()->toIso8601String()]);
    }

    /** CSV of a saved report's current result. */
    public function export(Request $request, string $id)
    {
        $r = $this->find($request, $id);
        $dataset = $this->datasetFor($r->dataset);
        $result = ReportQuery::run($dataset, ReportQuery::validate($dataset, $r->definition), $this->tenantId());
        $this->audit->record('reporting', 'report', $r->id, 'EXPORT', ['rows' => $result['rowCount']]);
        $cell = function ($v) {
            $s = (string) ($v ?? '');
            // Spreadsheet formula injection: never let a cell start with = + - @.
            if ($s !== '' && in_array($s[0], ['=', '+', '-', '@'], true) && ! is_numeric($s)) {
                $s = "'".$s;
            }

            return '"'.str_replace('"', '""', $s).'"';
        };
        $lines = [implode(',', array_map(fn ($c) => $cell($c['label'].($c['type'] === 'money' ? ' (cents)' : '')), $result['columns']))];
        foreach ($result['rows'] as $row) {
            $lines[] = implode(',', array_map(fn ($c) => $cell($row[$c['key']] ?? null), $result['columns']));
        }
        $name = preg_replace('/[^A-Za-z0-9_-]+/', '-', $r->name) ?: 'report';

        return response(implode("\r\n", $lines)."\r\n", 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => "attachment; filename=\"{$name}.csv\""]);
    }

    public function pin(Request $request, string $id): JsonResponse
    {
        $r = $this->find($request, $id);
        $me = $request->user()->id;
        if (! ReportPin::where('user_id', $me)->where('report_id', $r->id)->exists()) {
            if (ReportPin::where('user_id', $me)->count() >= 12) {
                throw new ConflictHttpException('Your dashboard holds at most 12 reports. Unpin one first.');
            }
            ReportPin::create(['user_id' => $me, 'report_id' => $r->id, 'sort_order' => ReportPin::where('user_id', $me)->max('sort_order') + 1]);
        }

        return $this->show($request, $r->id);
    }

    public function unpin(Request $request, string $id): JsonResponse
    {
        ReportPin::where('user_id', $request->user()->id)->where('report_id', $id)->delete();

        return ApiResponse::ok(null, 'Unpinned');
    }

    /** The caller's pinned reports, each run fresh; one that fails or is no longer readable says so instead of breaking the page. */
    public function dashboard(Request $request): JsonResponse
    {
        $pins = ReportPin::with('report')->where('user_id', $request->user()->id)->orderBy('sort_order')->get();
        $widgets = [];
        foreach ($pins as $pin) {
            $r = $pin->report;
            if (! $r || ($r->visibility !== 'TENANT' && $r->owner_id !== $request->user()->id)) {
                continue;
            }
            $dataset = ReportQuery::dataset($r->dataset);
            $widget = ['report' => $this->present($r, $request), 'result' => null, 'error' => null];
            if (! $dataset || ! $this->allows($dataset['permission'])) {
                $widget['error'] = 'You no longer have access to this data.';
            } else {
                try {
                    $def = ReportQuery::validate($dataset, $r->definition);
                    $def['limit'] = min($def['limit'], 50);
                    $widget['result'] = ReportQuery::run($dataset, $def, $this->tenantId()) + ['chart' => $def['chart']];
                } catch (ValidationException) {
                    $widget['error'] = 'This report needs fixing before it can run.';
                }
            }
            $widgets[] = $widget;
        }

        return ApiResponse::ok($widgets);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function visibleQuery(Request $request)
    {
        $me = $request->user()->id;

        return ReportDefinition::query()->where(fn ($q) => $q->where('visibility', 'TENANT')->orWhere('owner_id', $me));
    }

    private function find(Request $request, string $id): ReportDefinition
    {
        return $this->visibleQuery($request)->findOr($id, fn () => throw new NotFoundHttpException('Report not found.'));
    }

    private function assertOwner(Request $request, ReportDefinition $r): void
    {
        if ($r->owner_id !== $request->user()->id && ! $this->allows('report.admin')) {
            throw new AccessDeniedHttpException('Only the person who built this report can change it.');
        }
    }

    /** @return array<string, mixed> */
    private function datasetFor(string $key): array
    {
        $dataset = ReportQuery::dataset($key);
        if (! $dataset) {
            throw ValidationException::withMessages(['dataset' => 'Unknown dataset.']);
        }
        if (! $this->allows($dataset['permission'])) {
            throw new AccessDeniedHttpException("You need {$dataset['permission']} to report on {$dataset['label']}.");
        }

        return $dataset;
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'name' => [$req, 'string', 'min:2', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'dataset' => [$partial ? 'prohibited' : 'required', 'string'],
            'definition' => [$req, 'array'],
            'visibility' => ['sometimes', Rule::in(['personal', 'tenant', 'PERSONAL', 'TENANT'])],
        ];
    }

    /** @return array<string, mixed> */
    private function present(ReportDefinition $r, Request $request): array
    {
        $dataset = ReportQuery::dataset($r->dataset);

        return [
            'id' => $r->id, 'name' => $r->name, 'description' => $r->description, 'dataset' => $r->dataset, 'datasetLabel' => $dataset['label'] ?? $r->dataset,
            'definition' => $r->definition, 'visibility' => strtolower($r->visibility), 'ownerName' => $r->owner_name,
            'canEdit' => $r->owner_id === $request->user()->id || $this->allows('report.admin'),
            'canRun' => $dataset !== null && $this->allows($dataset['permission']),
            'lastRunAt' => $r->last_run_at?->toIso8601String(), 'lastRowCount' => $r->last_row_count, 'updatedAt' => $r->updated_at?->toIso8601String(),
        ];
    }
}
