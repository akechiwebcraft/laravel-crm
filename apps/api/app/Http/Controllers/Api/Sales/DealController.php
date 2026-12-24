<?php

namespace App\Http\Controllers\Api\Sales;

use App\Http\Controllers\Api\ApiController;
use App\Models\Company;
use App\Models\Deal;
use App\Models\DealActivity;
use App\Models\DealStage;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;

/**
 * Ported from services/sales-service (deals, pipeline, activity). A deal's
 * status (OPEN/WON/LOST) is always derived from its stage, never set directly.
 * Not ported yet: members, governance/approvals, timeline, targets/forecast,
 * export.
 */
class DealController extends ApiController
{
    private const FIELDS = [
        'name' => 'name', 'companyId' => 'company_id', 'account' => 'account', 'contactName' => 'contact_name',
        'amountCents' => 'amount_cents', 'currency' => 'currency', 'probability' => 'probability',
        'ownerId' => 'owner_id', 'source' => 'source', 'expectedCloseDate' => 'expected_close_date',
    ];

    private const SORTABLE = [
        'name' => 'name', 'amountCents' => 'amount_cents', 'probability' => 'probability',
        'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
        'expectedCloseDate' => 'expected_close_date', 'stage' => 'stage',
    ];

    public function stages(): JsonResponse
    {
        return ApiResponse::ok(DealStage::orderBy('sort_order')->get()->map(self::stage(...))->values());
    }

    /**
     * Board summary: count and value per stage. Values are summed per
     * currency, never across currencies.
     */
    public function pipeline(): JsonResponse
    {
        $rows = Deal::query()
            ->select('stage', 'currency', DB::raw('COUNT(*) as deal_count'), DB::raw('COALESCE(SUM(amount_cents), 0) as total_cents'))
            ->groupBy('stage', 'currency')
            ->get()
            ->groupBy('stage');

        $columns = DealStage::orderBy('sort_order')->get()->map(function (DealStage $s) use ($rows) {
            $group = $rows->get($s->key, collect());

            return self::stage($s) + [
                'count' => (int) $group->sum('deal_count'),
                'totals' => $group->map(fn ($r) => ['currency' => $r->currency, 'amountCents' => (int) $r->total_cents])->values(),
            ];
        });

        return ApiResponse::ok($columns->values());
    }

    public function index(Request $request): JsonResponse
    {
        $query = Deal::query();

        foreach (['stage' => 'stage', 'companyId' => 'company_id', 'ownerId' => 'owner_id'] as $param => $column) {
            if ($value = $request->query($param)) {
                $query->where($column, $value);
            }
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, ['OPEN', 'WON', 'LOST'], true)) {
            $query->where('status', $status);
        }
        $this->applySearch($query, $request->query('search'), ['name', 'account', 'contact_name']);
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(creating: true));

        $deal = DB::transaction(function () use ($data, $request) {
            $deal = new Deal($this->columns($data));
            $deal->created_by = $request->user()->id;
            $this->fillSnapshots($deal);
            $stageKey = $data['stage'] ?? DealStage::orderBy('sort_order')->where('is_won', false)->where('is_lost', false)->value('key');
            $this->applyStage($deal, $stageKey, array_key_exists('probability', $data) && $data['probability'] !== null);
            $deal->save();
            $this->log($deal, $request, 'created', null);

            return $deal;
        });

        $this->audit->record('sales', 'sales.deal', $deal->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(self::present($deal->refresh()), 'Deal created');
    }

    public function show(string $id): JsonResponse
    {
        $deal = Deal::findOrFail($id);

        return ApiResponse::ok(self::present($deal) + [
            'activity' => $deal->activities()->latest('created_at')->limit(50)->get()->map(fn (DealActivity $a) => [
                'id' => $a->id,
                'action' => $a->action,
                'actorName' => $a->actor_name,
                'detail' => $a->detail,
                'createdAt' => $a->created_at?->toIso8601String(),
            ]),
        ]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $deal = Deal::findOrFail($id);
        $data = $request->validate($this->rules(creating: false));
        $this->assertNotStale($deal, $request);

        DB::transaction(function () use ($deal, $data, $request) {
            $deal->fill($this->columns($data));
            $this->fillSnapshots($deal);
            if (isset($data['stage']) && $data['stage'] !== $deal->stage) {
                $from = $deal->stage;
                $this->applyStage($deal, $data['stage'], array_key_exists('probability', $data) && $data['probability'] !== null);
                $this->log($deal, $request, 'stage_change', "{$from} → {$deal->stage}");
            }
            $deal->save();
        });

        $this->audit->record('sales', 'sales.deal', $deal->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($deal->refresh()), 'Deal updated');
    }

    /** POST /sales/deals/{id}/move — board drag / "Move to…" menu. */
    public function move(Request $request, string $id): JsonResponse
    {
        $deal = Deal::findOrFail($id);
        $data = $request->validate(['stage' => ['required', 'string', $this->stageRule()]]);

        if ($data['stage'] !== $deal->stage) {
            DB::transaction(function () use ($deal, $data, $request) {
                $from = $deal->stage;
                $this->applyStage($deal, $data['stage'], false);
                $deal->save();
                $this->log($deal, $request, 'stage_change', "{$from} → {$deal->stage}");
            });
            $this->audit->record('sales', 'sales.deal', $deal->id, 'MOVE', ['stage' => $deal->stage]);
        }

        return ApiResponse::ok(self::present($deal->refresh()), 'Deal moved');
    }

    public function addNote(Request $request, string $id): JsonResponse
    {
        $deal = Deal::findOrFail($id);
        $data = $request->validate(['body' => ['required', 'string', 'max:5000']]);
        $this->log($deal, $request, 'note', $data['body']);
        $this->audit->record('sales', 'sales.deal', $deal->id, 'NOTE');

        return ApiResponse::created(null, 'Note added');
    }

    public function destroy(string $id): JsonResponse
    {
        $deal = Deal::findOrFail($id);
        $deal->delete();
        $this->audit->record('sales', 'sales.deal', $deal->id, 'DELETE');

        return ApiResponse::ok(null, 'Deal deleted');
    }

    /**
     * Moves a deal into a stage: status follows the stage's won/lost flags,
     * won_at/lost_at are stamped, and the stage's default probability applies
     * unless the caller set one explicitly.
     */
    private function applyStage(Deal $deal, string $stageKey, bool $keepProbability): void
    {
        $stage = DealStage::where('key', $stageKey)->firstOrFail();
        $deal->stage = $stage->key;
        $deal->status = $stage->status();
        $deal->won_at = $stage->is_won ? ($deal->won_at ?? now()) : null;
        $deal->lost_at = $stage->is_lost ? ($deal->lost_at ?? now()) : null;
        if (! $keepProbability) {
            $deal->probability = $stage->probability;
        }
    }

    /**
     * Null probability means "use the stage default" and null currency means
     * "unchanged"; neither column is nullable, so both are dropped.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function columns(array $data): array
    {
        return array_filter(
            $this->toColumns($data, self::FIELDS),
            fn ($value, $column) => ! (in_array($column, ['probability', 'currency'], true) && $value === null),
            ARRAY_FILTER_USE_BOTH,
        );
    }

    /** Owner and account names are snapshots so lists need no joins. */
    private function fillSnapshots(Deal $deal): void
    {
        if ($deal->isDirty('owner_id')) {
            $deal->owner_name = $deal->owner_id ? User::find($deal->owner_id)?->name : null;
        }
        if ($deal->isDirty('company_id') && $deal->company_id && ! $deal->isDirty('account')) {
            $deal->account = Company::find($deal->company_id)?->name;
        }
    }

    private function log(Deal $deal, Request $request, string $action, ?string $detail): void
    {
        DealActivity::create([
            'deal_id' => $deal->id,
            'action' => $action,
            'actor_id' => $request->user()->id,
            'actor_name' => $request->user()->name,
            'detail' => $detail,
        ]);
    }

    private function stageRule(): Exists
    {
        return Rule::exists('deal_stages', 'key')->where('tenant_id', $this->tenantId());
    }

    /** @return array<string, mixed> */
    private function rules(bool $creating): array
    {
        return [
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'min:1', 'max:160'],
            'stage' => ['sometimes', 'string', $this->stageRule()],
            'companyId' => ['nullable', 'uuid', $this->inTenant('companies')],
            'account' => ['nullable', 'string', 'max:160'],
            'contactName' => ['nullable', 'string', 'max:160'],
            'amountCents' => ['nullable', 'integer', 'min:0'],
            'currency' => ['nullable', 'string', 'size:3'],
            'probability' => ['nullable', 'integer', 'min:0', 'max:100'],
            'ownerId' => ['nullable', 'uuid', $this->tenantMember()],
            'source' => ['nullable', 'string', 'max:60'],
            'expectedCloseDate' => ['nullable', 'date_format:Y-m-d'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }

    private static function stage(DealStage $s): array
    {
        return [
            'key' => $s->key,
            'label' => $s->label,
            'probability' => $s->probability,
            'color' => $s->color,
            'isWon' => $s->is_won,
            'isLost' => $s->is_lost,
        ];
    }

    public static function present(Deal $d): array
    {
        return [
            'id' => $d->id,
            'name' => $d->name,
            'companyId' => $d->company_id,
            'account' => $d->account,
            'contactName' => $d->contact_name,
            'stage' => $d->stage,
            'status' => strtolower($d->status),
            'amountCents' => $d->amount_cents,
            'currency' => $d->currency,
            'probability' => $d->probability,
            'ownerId' => $d->owner_id,
            'ownerName' => $d->owner_name,
            'source' => $d->source,
            'expectedCloseDate' => self::date($d->expected_close_date),
            'wonAt' => $d->won_at?->toIso8601String(),
            'lostAt' => $d->lost_at?->toIso8601String(),
            'createdAt' => $d->created_at?->toIso8601String(),
            'updatedAt' => $d->updated_at?->toIso8601String(),
        ];
    }
}
