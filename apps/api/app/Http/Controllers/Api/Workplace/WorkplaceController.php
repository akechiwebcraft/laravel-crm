<?php

namespace App\Http\Controllers\Api\Workplace;

use App\Authorization\GrantResolver;
use App\Authorization\ModuleRegistry;
use App\Http\Controllers\Api\ApiController;
use App\Models\Announcement;
use App\Models\AnnouncementAck;
use App\Models\Asset;
use App\Models\AssetAssignment;
use App\Models\Employee;
use App\Models\ExpenseItem;
use App\Models\ExpenseReport;
use App\Models\PolicyAck;
use App\Models\WorkplacePolicy;
use App\Support\ApiResponse;
use App\Support\Notifier;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Workplace (workplace-service): company assets and who holds them,
 * announcements and policies people acknowledge, and expense claims.
 */
class WorkplaceController extends ApiController
{
    // ── Assets ─────────────────────────────────────────────────────────────

    public function assets(Request $request): JsonResponse
    {
        $q = Asset::with('currentAssignment.employee:id,name');
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Asset::STATUSES, true)) {
            $q->where('status', $status);
        }
        $this->applySearch($q, $request->query('search'), ['name', 'asset_tag', 'serial_number', 'category']);
        $q->orderBy('name');
        [$items, $meta] = Pagination::paginate($q, $request, self::presentAsset(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Assets currently assigned to the caller's employee record. */
    public function myAssets(Request $request): JsonResponse
    {
        $this->requireModule();
        $employeeIds = Employee::where('user_id', $request->user()->id)->pluck('id');
        $assets = Asset::with('currentAssignment.employee:id,name')->whereHas('currentAssignment', fn ($q) => $q->whereIn('employee_id', $employeeIds))->orderBy('name')->get();

        return ApiResponse::ok($assets->map(self::presentAsset(...))->values());
    }

    public function showAsset(string $id): JsonResponse
    {
        $asset = Asset::with(['currentAssignment.employee:id,name', 'assignments.employee:id,name'])->findOrFail($id);

        return ApiResponse::ok(self::presentAsset($asset) + [
            'history' => $asset->assignments->map(fn (AssetAssignment $a) => [
                'id' => $a->id, 'employeeId' => $a->employee_id, 'employeeName' => $a->employee?->name, 'assignedAt' => $a->assigned_at?->toIso8601String(),
                'returnedAt' => $a->returned_at?->toIso8601String(), 'condition' => $a->condition, 'notes' => $a->notes,
            ])->values(),
        ]);
    }

    public function storeAsset(Request $request): JsonResponse
    {
        $asset = Asset::create($this->assetColumns($request->validate($this->assetRules(null))));
        $this->audit->record('workplace', 'workplace.asset', $asset->id, 'CREATE');

        return ApiResponse::created(self::presentAsset($asset->load('currentAssignment')), 'Asset added');
    }

    public function updateAsset(Request $request, string $id): JsonResponse
    {
        $asset = Asset::findOrFail($id);
        $this->assertNotStale($asset, $request);
        $data = $request->validate($this->assetRules($asset));
        $columns = $this->assetColumns($data);
        // ASSIGNED is set by assigning, never by hand, and an assigned asset must be returned first.
        if (isset($columns['status']) && $columns['status'] !== $asset->status && ($columns['status'] === 'ASSIGNED' || $asset->status === 'ASSIGNED')) {
            throw ValidationException::withMessages(['status' => $asset->status === 'ASSIGNED' ? 'Return the asset before changing its status.' : 'Assign the asset to someone instead.']);
        }
        $asset->update($columns);
        $this->audit->record('workplace', 'workplace.asset', $asset->id, 'UPDATE', $this->auditMeta($request));

        return $this->showAsset($asset->id);
    }

    public function destroyAsset(string $id): JsonResponse
    {
        $asset = Asset::findOrFail($id);
        if ($asset->status === 'ASSIGNED') {
            throw new ConflictHttpException('Return the asset before deleting it.');
        }
        $asset->delete();
        $this->audit->record('workplace', 'workplace.asset', $asset->id, 'DELETE');

        return ApiResponse::ok(null, 'Asset deleted');
    }

    public function assign(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['employeeId' => ['required', 'uuid', $this->inTenant('employees')], 'condition' => ['nullable', 'string', 'max:120'], 'notes' => ['nullable', 'string', 'max:500']]);
        $asset = DB::transaction(function () use ($id, $data) {
            $asset = Asset::lockForUpdate()->findOrFail($id);
            if ($asset->status !== 'AVAILABLE') {
                throw new ConflictHttpException($asset->status === 'ASSIGNED' ? 'This asset is already assigned. Return it first.' : 'Only an available asset can be assigned.');
            }
            AssetAssignment::create(['asset_id' => $asset->id, 'employee_id' => $data['employeeId'], 'assigned_at' => now(), 'condition' => $data['condition'] ?? null, 'notes' => $data['notes'] ?? null]);
            $asset->update(['status' => 'ASSIGNED']);

            return $asset;
        });
        $userId = Employee::whereKey($data['employeeId'])->value('user_id');
        if ($userId) {
            Notifier::send($userId, 'workplace', "{$asset->name} was assigned to you", $asset->asset_tag, '/workplace/my-assets');
        }
        $this->audit->record('workplace', 'workplace.asset', $asset->id, 'ASSIGN', ['employeeId' => $data['employeeId']]);

        return $this->showAsset($asset->id);
    }

    public function returnAsset(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['condition' => ['nullable', 'string', 'max:120'], 'status' => ['sometimes', Rule::in(['available', 'maintenance', 'lost', 'retired'])]]);
        DB::transaction(function () use ($id, $data) {
            $asset = Asset::lockForUpdate()->findOrFail($id);
            $open = AssetAssignment::where('asset_id', $asset->id)->whereNull('returned_at')->first();
            if (! $open) {
                throw new ConflictHttpException('This asset is not assigned.');
            }
            $open->update(['returned_at' => now(), 'condition' => $data['condition'] ?? $open->condition]);
            $asset->update(['status' => strtoupper($data['status'] ?? 'available')]);
        });
        $this->audit->record('workplace', 'workplace.asset', $id, 'RETURN');

        return $this->showAsset($id);
    }

    // ── Announcements ──────────────────────────────────────────────────────

    /** Published, unexpired and aimed at the caller (or every one, for announcement managers). */
    public function announcements(Request $request): JsonResponse
    {
        $this->requireModule();
        $me = $request->user()->id;
        $manager = $this->allows('workplace.announcement.manage') && $request->query('scope') === 'manage';
        $q = Announcement::with('department:id,name')->withCount('acks')->latest('published_at')->latest();
        if (! $manager) {
            $dept = Employee::where('user_id', $me)->value('department_id');
            $q->whereNotNull('published_at')->where('published_at', '<=', now())
                ->where(fn ($w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', now()))
                ->where(fn ($w) => $w->whereNull('department_id')->orWhere('department_id', $dept));
        }
        $acked = AnnouncementAck::where('user_id', $me)->pluck('announcement_id')->all();
        $audience = $manager ? $this->audienceSize() : null;

        return ApiResponse::ok($q->limit(100)->get()->map(fn (Announcement $a) => self::presentAnnouncement($a, in_array($a->id, $acked, true)) + ($manager ? ['ackCount' => $a->acks_count, 'audienceSize' => $a->department_id ? $this->audienceSize($a->department_id) : $audience] : []))->values());
    }

    public function storeAnnouncement(Request $request): JsonResponse
    {
        $data = $request->validate($this->announcementRules(false));
        $a = Announcement::create($this->announcementColumns($data) + ['author_id' => $request->user()->id, 'author_name' => $request->user()->name]);
        $this->audit->record('workplace', 'workplace.announcement', $a->id, 'CREATE');

        return ApiResponse::created(self::presentAnnouncement($a->load('department:id,name'), false), 'Announcement saved');
    }

    public function updateAnnouncement(Request $request, string $id): JsonResponse
    {
        $a = Announcement::findOrFail($id);
        $this->assertNotStale($a, $request);
        $a->update($this->announcementColumns($request->validate($this->announcementRules(true))));
        $this->audit->record('workplace', 'workplace.announcement', $a->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentAnnouncement($a->load('department:id,name'), false), 'Announcement saved');
    }

    public function publishAnnouncement(string $id): JsonResponse
    {
        $a = Announcement::findOrFail($id);
        if ($a->published_at) {
            throw new ConflictHttpException('Already published.');
        }
        $a->update(['published_at' => now()]);
        foreach ($this->audienceUserIds($a->department_id) as $userId) {
            Notifier::send($userId, 'workplace', $a->title, $a->requires_ack ? 'Please read and acknowledge.' : null, '/workplace/announcements');
        }
        $this->audit->record('workplace', 'workplace.announcement', $a->id, 'PUBLISH');

        return ApiResponse::ok(self::presentAnnouncement($a->load('department:id,name'), false), 'Published');
    }

    public function destroyAnnouncement(string $id): JsonResponse
    {
        $a = Announcement::findOrFail($id);
        $a->delete();
        $this->audit->record('workplace', 'workplace.announcement', $a->id, 'DELETE');

        return ApiResponse::ok(null, 'Announcement deleted');
    }

    public function ackAnnouncement(Request $request, string $id): JsonResponse
    {
        $this->requireModule();
        $me = $request->user()->id;
        $dept = Employee::where('user_id', $me)->value('department_id');
        $a = Announcement::whereNotNull('published_at')->where('published_at', '<=', now())
            ->where(fn ($w) => $w->whereNull('department_id')->orWhere('department_id', $dept))->find($id);
        if (! $a) {
            throw new NotFoundHttpException('Announcement not found.');
        }
        AnnouncementAck::firstOrCreate(['announcement_id' => $a->id, 'user_id' => $me], ['acked_at' => now()]);
        $this->audit->record('workplace', 'workplace.announcement', $a->id, 'ACKNOWLEDGE');

        return ApiResponse::ok(self::presentAnnouncement($a->load('department:id,name'), true), 'Acknowledged');
    }

    // ── Policies ───────────────────────────────────────────────────────────

    public function policies(Request $request): JsonResponse
    {
        $this->requireModule();
        $me = $request->user()->id;
        $manager = $this->allows('workplace.policy.manage') && $request->query('scope') === 'manage';
        $q = WorkplacePolicy::query()->orderBy('category')->orderBy('title');
        if (! $manager) {
            $q->whereNotNull('published_at');
        }
        $acks = PolicyAck::where('user_id', $me)->get()->groupBy('policy_id');
        $members = $manager ? $this->audienceSize() : null;

        return ApiResponse::ok($q->get()->map(function (WorkplacePolicy $p) use ($acks, $members) {
            $ackedCurrent = ($acks[$p->id] ?? collect())->contains('version', $p->version);
            $row = self::presentPolicy($p, $ackedCurrent);
            if ($members !== null) {
                $row += ['ackCount' => PolicyAck::where('policy_id', $p->id)->where('version', $p->version)->count(), 'audienceSize' => $members];
            }

            return $row;
        })->values());
    }

    public function showPolicy(Request $request, string $id): JsonResponse
    {
        $this->requireModule();
        $q = WorkplacePolicy::query();
        if (! $this->allows('workplace.policy.manage')) {
            $q->whereNotNull('published_at');
        }
        $p = $q->findOr($id, fn () => throw new NotFoundHttpException('Policy not found.'));
        $acked = PolicyAck::where('policy_id', $p->id)->where('user_id', $request->user()->id)->where('version', $p->version)->exists();

        return ApiResponse::ok(self::presentPolicy($p, $acked) + ['content' => $p->content]);
    }

    public function storePolicy(Request $request): JsonResponse
    {
        $data = $request->validate($this->policyRules(false));
        $p = WorkplacePolicy::create($this->toColumns($data, self::POLICY_FIELDS) + ['author_id' => $request->user()->id]);
        $this->audit->record('workplace', 'workplace.policy', $p->id, 'CREATE');

        return ApiResponse::created(self::presentPolicy($p, false) + ['content' => $p->content], 'Policy saved');
    }

    /** Changing the text of a published policy makes a new version: everyone acknowledges again. */
    public function updatePolicy(Request $request, string $id): JsonResponse
    {
        $p = WorkplacePolicy::findOrFail($id);
        $this->assertNotStale($p, $request);
        $p->fill($this->toColumns($request->validate($this->policyRules(true)), self::POLICY_FIELDS));
        if ($p->published_at && $p->isDirty('content')) {
            $p->version++;
            $p->published_at = now();
        }
        $p->save();
        $this->audit->record('workplace', 'workplace.policy', $p->id, 'UPDATE', $this->auditMeta($request) + ['version' => $p->version]);

        return $this->showPolicy($request, $p->id);
    }

    public function publishPolicy(Request $request, string $id): JsonResponse
    {
        $p = WorkplacePolicy::findOrFail($id);
        if ($p->published_at) {
            throw new ConflictHttpException('Already published. Edit its text to publish a new version.');
        }
        $p->update(['published_at' => now()]);
        foreach ($this->audienceUserIds(null) as $userId) {
            Notifier::send($userId, 'workplace', "New policy: {$p->title}", $p->requires_ack ? 'Please read and acknowledge.' : null, "/workplace/policies/{$p->id}");
        }
        $this->audit->record('workplace', 'workplace.policy', $p->id, 'PUBLISH');

        return $this->showPolicy($request, $p->id);
    }

    public function destroyPolicy(string $id): JsonResponse
    {
        $p = WorkplacePolicy::findOrFail($id);
        $p->delete();
        $this->audit->record('workplace', 'workplace.policy', $p->id, 'DELETE');

        return ApiResponse::ok(null, 'Policy deleted');
    }

    public function ackPolicy(Request $request, string $id): JsonResponse
    {
        $this->requireModule();
        $p = WorkplacePolicy::whereNotNull('published_at')->findOr($id, fn () => throw new NotFoundHttpException('Policy not found.'));
        PolicyAck::firstOrCreate(['policy_id' => $p->id, 'user_id' => $request->user()->id, 'version' => $p->version], ['acked_at' => now()]);
        $this->audit->record('workplace', 'workplace.policy', $p->id, 'ACKNOWLEDGE', ['version' => $p->version]);

        return $this->showPolicy($request, $p->id);
    }

    // ── Expenses ───────────────────────────────────────────────────────────

    /** Mine, or (scope=team, for approvers) everyone's that has been submitted. */
    public function expenses(Request $request): JsonResponse
    {
        $q = ExpenseReport::query()->latest();
        if ($request->query('scope') === 'team') {
            if (! $this->allows('workplace.expense.approve')) {
                throw new NotFoundHttpException('Not found.');
            }
            $q->where('status', '!=', 'DRAFT');
        } else {
            $q->where('user_id', $request->user()->id);
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, ExpenseReport::STATUSES, true)) {
            $q->where('status', $status);
        }
        [$items, $meta] = Pagination::paginate($q, $request, self::presentExpense(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function showExpense(Request $request, string $id): JsonResponse
    {
        $r = $this->visibleExpense($request, $id)->load('items');

        return ApiResponse::ok(self::presentExpense($r) + [
            'items' => $r->items->map(fn (ExpenseItem $i) => ['id' => $i->id, 'description' => $i->description, 'category' => $i->category, 'amountCents' => $i->amount_cents, 'expenseDate' => self::date($i->expense_date)])->values(),
            'isMine' => $r->user_id === $request->user()->id,
            'canDecide' => $r->status === 'SUBMITTED' && $r->user_id !== $request->user()->id && $this->allows('workplace.expense.approve'),
        ]);
    }

    public function storeExpense(Request $request): JsonResponse
    {
        $data = $request->validate(['title' => ['required', 'string', 'min:2', 'max:160'], 'currency' => ['required', 'string', 'size:3']]);
        $r = ExpenseReport::create(['user_id' => $request->user()->id, 'owner_name' => $request->user()->name, 'title' => trim($data['title']), 'currency' => strtoupper($data['currency'])]);
        $this->audit->record('workplace', 'workplace.expense', $r->id, 'CREATE');

        return $this->showExpense($request, $r->id)->setStatusCode(201);
    }

    public function addExpenseItem(Request $request, string $id): JsonResponse
    {
        $r = $this->ownDraft($request, $id);
        $data = $request->validate([
            'description' => ['required', 'string', 'max:200'], 'category' => ['nullable', 'string', 'max:60'],
            'amountCents' => ['required', 'integer', 'min:1', 'max:100000000'], 'expenseDate' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
        ], ['expenseDate.before_or_equal' => 'An expense cannot be in the future.']);
        ExpenseItem::create(['report_id' => $r->id, 'description' => trim($data['description']), 'category' => $data['category'] ?? null, 'amount_cents' => $data['amountCents'], 'expense_date' => $data['expenseDate']]);
        $this->retotal($r);

        return $this->showExpense($request, $r->id);
    }

    public function removeExpenseItem(Request $request, string $id, string $itemId): JsonResponse
    {
        $r = $this->ownDraft($request, $id);
        ExpenseItem::where('report_id', $r->id)->findOrFail($itemId)->delete();
        $this->retotal($r);

        return $this->showExpense($request, $r->id);
    }

    public function destroyExpense(Request $request, string $id): JsonResponse
    {
        $r = $this->ownDraft($request, $id);
        $r->delete();
        $this->audit->record('workplace', 'workplace.expense', $r->id, 'DELETE');

        return ApiResponse::ok(null, 'Expense report deleted');
    }

    public function submitExpense(Request $request, string $id): JsonResponse
    {
        $r = $this->ownDraft($request, $id);
        if ($r->total_cents === 0) {
            throw ValidationException::withMessages(['items' => 'Add at least one expense first.']);
        }
        $r->update(['status' => 'SUBMITTED', 'submitted_at' => now(), 'decided_by' => null, 'decided_by_name' => null, 'decided_at' => null, 'decision_note' => null]);
        $this->audit->record('workplace', 'workplace.expense', $r->id, 'SUBMIT', ['totalCents' => $r->total_cents]);

        return $this->showExpense($request, $r->id);
    }

    public function decideExpense(Request $request, string $id, string $decision): JsonResponse
    {
        $data = $request->validate(['note' => [$decision === 'reject' ? 'required' : 'nullable', 'string', 'max:500']], ['note.required' => 'Say why the claim is rejected.']);
        $r = ExpenseReport::findOrFail($id);
        if ($r->user_id === $request->user()->id) {
            throw new ConflictHttpException('Someone else has to decide on your own expenses.');
        }
        $next = ['approve' => ['SUBMITTED', 'APPROVED'], 'reject' => ['SUBMITTED', 'REJECTED'], 'reimburse' => ['APPROVED', 'REIMBURSED']][$decision];
        if ($r->status !== $next[0]) {
            throw new ConflictHttpException($decision === 'reimburse' ? 'Only an approved claim can be marked reimbursed.' : 'Only a submitted claim can be decided.');
        }
        $r->update($decision === 'reimburse'
            ? ['status' => 'REIMBURSED', 'reimbursed_at' => now()]
            : ['status' => $next[1], 'decided_by' => $request->user()->id, 'decided_by_name' => $request->user()->name, 'decided_at' => now(), 'decision_note' => $data['note'] ?? null]);
        Notifier::send($r->user_id, 'workplace', "Expense claim \"{$r->title}\" ".strtolower($next[1]), $data['note'] ?? null, "/workplace/expenses/{$r->id}");
        $this->audit->record('workplace', 'workplace.expense', $r->id, strtoupper($decision));

        return $this->showExpense($request, $r->id);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** Member-wide routes carry no permission, so a switched-off module is checked here. */
    private function requireModule(): void
    {
        if (ModuleRegistry::blocked(app(GrantResolver::class)->disabledPrefixes($this->tenantId()), 'workplace.view')) {
            throw new NotFoundHttpException('Workplace is switched off in this workspace.');
        }
    }

    private const POLICY_FIELDS = ['title' => 'title', 'category' => 'category', 'content' => 'content', 'requiresAck' => 'requires_ack', 'effectiveAt' => 'effective_at'];

    private function visibleExpense(Request $request, string $id): ExpenseReport
    {
        $r = ExpenseReport::findOr($id, fn () => throw new NotFoundHttpException('Expense report not found.'));
        $mine = $r->user_id === $request->user()->id;
        if (! $mine && ! ($r->status !== 'DRAFT' && $this->allows('workplace.expense.approve'))) {
            throw new NotFoundHttpException('Expense report not found.');
        }

        return $r;
    }

    private function ownDraft(Request $request, string $id): ExpenseReport
    {
        $r = ExpenseReport::where('user_id', $request->user()->id)->findOr($id, fn () => throw new NotFoundHttpException('Expense report not found.'));
        if (! in_array($r->status, ['DRAFT', 'REJECTED'], true)) {
            throw new ConflictHttpException('This claim has been submitted and is locked.');
        }
        if ($r->status === 'REJECTED') {
            $r->update(['status' => 'DRAFT']); // editing a rejected claim reopens it
        }

        return $r;
    }

    private function retotal(ExpenseReport $r): void
    {
        $r->update(['total_cents' => (int) ExpenseItem::where('report_id', $r->id)->sum('amount_cents')]);
    }

    /** Active members, optionally only those whose employee record is in a department. @return list<string> */
    private function audienceUserIds(?string $departmentId): array
    {
        $members = DB::table('tenant_user')->where('tenant_id', $this->tenantId())->where('status', 'active')->pluck('user_id');
        if ($departmentId) {
            return Employee::where('department_id', $departmentId)->whereIn('user_id', $members)->pluck('user_id')->unique()->values()->all();
        }

        return $members->all();
    }

    private function audienceSize(?string $departmentId = null): int
    {
        return count($this->audienceUserIds($departmentId));
    }

    /** @return array<string, mixed> */
    private function assetRules(?Asset $asset): array
    {
        return [
            'name' => [$asset ? 'sometimes' : 'required', 'string', 'max:120'],
            'assetTag' => ['nullable', 'string', 'max:40', Rule::unique('assets', 'asset_tag')->where('tenant_id', $this->tenantId())->ignore($asset?->id)],
            'category' => ['nullable', 'string', 'max:60'], 'make' => ['nullable', 'string', 'max:60'], 'model' => ['nullable', 'string', 'max:60'],
            'serialNumber' => ['nullable', 'string', 'max:80'], 'purchaseDate' => ['nullable', 'date_format:Y-m-d'],
            'purchaseCostCents' => ['nullable', 'integer', 'min:0', 'max:100000000000'], 'currency' => ['sometimes', 'string', 'size:3'],
            'status' => ['sometimes', 'string'], 'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function assetColumns(array $data): array
    {
        $c = $this->toColumns($data, ['name' => 'name', 'assetTag' => 'asset_tag', 'category' => 'category', 'make' => 'make', 'model' => 'model', 'serialNumber' => 'serial_number', 'purchaseDate' => 'purchase_date', 'purchaseCostCents' => 'purchase_cost_cents', 'currency' => 'currency', 'status' => 'status', 'notes' => 'notes']);
        if (isset($c['status']) && ! in_array($c['status'], Asset::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Unknown status.']);
        }

        return $c;
    }

    /** @return array<string, mixed> */
    private function announcementRules(bool $partial): array
    {
        return [
            'title' => [$partial ? 'sometimes' : 'required', 'string', 'max:160'],
            'body' => [$partial ? 'sometimes' : 'required', 'string', 'max:20000'],
            'departmentId' => ['nullable', 'uuid', $this->inTenant('departments')],
            'requiresAck' => ['sometimes', 'boolean'],
            'expiresAt' => ['nullable', 'date', 'after:now'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function announcementColumns(array $data): array
    {
        return $this->toColumns($data, ['title' => 'title', 'body' => 'body', 'departmentId' => 'department_id', 'requiresAck' => 'requires_ack', 'expiresAt' => 'expires_at']);
    }

    /** @return array<string, mixed> */
    private function policyRules(bool $partial): array
    {
        return [
            'title' => [$partial ? 'sometimes' : 'required', 'string', 'max:160'],
            'category' => ['nullable', 'string', 'max:60'],
            'content' => [$partial ? 'sometimes' : 'required', 'string', 'max:100000'],
            'requiresAck' => ['sometimes', 'boolean'],
            'effectiveAt' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    /** @return array<string, mixed> */
    private static function presentAsset(Asset $a): array
    {
        $cur = $a->currentAssignment;

        return [
            'id' => $a->id, 'name' => $a->name, 'assetTag' => $a->asset_tag, 'category' => $a->category, 'make' => $a->make, 'model' => $a->model,
            'serialNumber' => $a->serial_number, 'purchaseDate' => self::date($a->purchase_date), 'purchaseCostCents' => $a->purchase_cost_cents,
            'currency' => $a->currency, 'status' => strtolower($a->status), 'notes' => $a->notes,
            'assignedTo' => $cur ? ['employeeId' => $cur->employee_id, 'name' => $cur->employee?->name, 'since' => $cur->assigned_at?->toIso8601String()] : null,
            'updatedAt' => $a->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentAnnouncement(Announcement $a, bool $acked): array
    {
        return [
            'id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'departmentId' => $a->department_id, 'departmentName' => $a->department?->name,
            'requiresAck' => $a->requires_ack, 'acknowledged' => $acked, 'publishedAt' => $a->published_at?->toIso8601String(),
            'expiresAt' => $a->expires_at?->toIso8601String(), 'authorName' => $a->author_name, 'updatedAt' => $a->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentPolicy(WorkplacePolicy $p, bool $acked): array
    {
        return [
            'id' => $p->id, 'title' => $p->title, 'category' => $p->category, 'version' => $p->version, 'requiresAck' => $p->requires_ack,
            'acknowledged' => $acked, 'effectiveAt' => self::date($p->effective_at), 'publishedAt' => $p->published_at?->toIso8601String(),
            'updatedAt' => $p->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentExpense(ExpenseReport $r): array
    {
        return [
            'id' => $r->id, 'title' => $r->title, 'ownerName' => $r->owner_name, 'status' => strtolower($r->status), 'currency' => $r->currency,
            'totalCents' => $r->total_cents, 'submittedAt' => $r->submitted_at?->toIso8601String(), 'decidedByName' => $r->decided_by_name,
            'decidedAt' => $r->decided_at?->toIso8601String(), 'decisionNote' => $r->decision_note, 'reimbursedAt' => $r->reimbursed_at?->toIso8601String(),
            'updatedAt' => $r->updated_at?->toIso8601String(),
        ];
    }
}
