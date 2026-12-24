<?php

namespace App\Http\Controllers\Api\Help;

use App\Http\Controllers\Api\ApiController;
use App\Models\Ticket;
use App\Models\TicketActivity;
use App\Models\TicketCategory;
use App\Models\TicketComment;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * Help-desk tickets, ported from services/help-service.
 *
 * Two audiences on one API:
 *  - reporters (`help.read`) see only tickets they opened and never internal notes;
 *  - agents (`help.update`) see every ticket, triage it and can post internal notes.
 * A reporter replying to a resolved/closed ticket reopens it, as in the Node version.
 */
class TicketController extends ApiController
{
    private const SORTABLE = [
        'number' => 'number', 'subject' => 'subject', 'status' => 'status', 'priority' => 'priority',
        'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = $this->visible(Ticket::query()->with('category'));

        foreach (['status' => Ticket::STATUSES, 'priority' => Ticket::PRIORITIES] as $param => $allowed) {
            $values = array_values(array_intersect(
                array_map('strtoupper', array_filter(explode(',', (string) $request->query($param)))),
                $allowed,
            ));
            if ($values !== []) {
                $query->whereIn($param, $values);
            }
        }
        if ($category = $request->query('categoryId')) {
            $category === 'none' ? $query->whereNull('category_id') : $query->where('category_id', $category);
        }
        if ($assignee = $request->query('assigneeId')) {
            match ($assignee) {
                'none' => $query->whereNull('assignee_id'),
                'me' => $query->where('assignee_id', $request->user()->id),
                default => $query->where('assignee_id', $assignee),
            };
        }
        $search = trim((string) $request->query('search'));
        if (preg_match('/^(?:TCK-)?(\d+)$/i', $search, $m)) {
            $query->where('number', (int) $m[1]);
        } else {
            $this->applySearch($query, $search, ['subject', 'body', 'reporter_name']);
        }
        Pagination::applySort($query, $request->query('sort') ?: '-createdAt', self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Counts by status over what the caller can see — feeds the queue tabs. */
    public function stats(Request $request): JsonResponse
    {
        $counts = $this->visible(Ticket::query())
            ->selectRaw('status, COUNT(*) as n')->groupBy('status')->pluck('n', 'status');
        $mine = $this->isAgent()
            ? Ticket::where('assignee_id', $request->user()->id)->whereIn('status', ['OPEN', 'PENDING'])->count()
            : null;

        return ApiResponse::ok([
            'byStatus' => collect(Ticket::STATUSES)->mapWithKeys(fn ($s) => [strtolower($s) => (int) ($counts[$s] ?? 0)]),
            'assignedToMeOpen' => $mine,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $agent = $this->isAgent();
        $data = $request->validate([
            'subject' => ['required', 'string', 'min:3', 'max:200'],
            'body' => ['nullable', 'string', 'max:20000'],
            'priority' => ['nullable', Rule::in(array_map('strtolower', Ticket::PRIORITIES))],
            'categoryId' => ['nullable', 'uuid', $this->inTenant('ticket_categories')],
            'tags' => ['nullable', 'array', 'max:10'],
            'tags.*' => ['string', 'min:1', 'max:30'],
            // Only agents route on intake; a reporter cannot pick who handles their ticket.
            'assigneeId' => [$agent ? 'nullable' : 'prohibited', 'uuid', $this->tenantMember()],
        ]);
        $user = $request->user();

        $ticket = DB::transaction(function () use ($data, $user) {
            $ticket = new Ticket([
                'subject' => trim($data['subject']),
                'body' => $data['body'] ?? null,
                'priority' => strtoupper($data['priority'] ?? 'medium'),
                'category_id' => $data['categoryId'] ?? null,
                'tags' => self::cleanTags($data['tags'] ?? []),
                'reporter_id' => $user->id,
                'reporter_name' => $user->name,
            ]);
            $ticket->number = (int) Ticket::lockForUpdate()->orderByDesc('number')->value('number') + 1;
            if ($assigneeId = $data['assigneeId'] ?? null) {
                $ticket->assignee_id = $assigneeId;
                $ticket->assignee_name = User::find($assigneeId)?->name;
            }
            $ticket->save();
            $this->log($ticket, 'created', null);

            return $ticket;
        });
        $this->audit->record('help', 'help.ticket', $ticket->id, 'CREATE');

        return ApiResponse::created(self::presentFull($ticket, false), 'Ticket opened');
    }

    public function show(string $id): JsonResponse
    {
        $ticket = $this->findVisible($id);

        return ApiResponse::ok(self::presentFull($ticket, $this->isAgent()));
    }

    /** Agent triage: status, priority, category, assignee, tags, subject. */
    public function update(Request $request, string $id): JsonResponse
    {
        $ticket = Ticket::findOrFail($id);
        $this->assertNotStale($ticket, $request);
        $data = $request->validate([
            'subject' => ['sometimes', 'string', 'min:3', 'max:200'],
            'body' => ['sometimes', 'nullable', 'string', 'max:20000'],
            'status' => ['sometimes', Rule::in(array_map('strtolower', Ticket::STATUSES))],
            'priority' => ['sometimes', Rule::in(array_map('strtolower', Ticket::PRIORITIES))],
            'categoryId' => ['sometimes', 'nullable', 'uuid', $this->inTenant('ticket_categories')],
            'assigneeId' => ['sometimes', 'nullable', 'uuid', $this->tenantMember()],
            'tags' => ['sometimes', 'nullable', 'array', 'max:10'],
            'tags.*' => ['string', 'min:1', 'max:30'],
        ]);

        DB::transaction(fn () => $this->applyChanges($ticket, $data));
        $this->audit->record('help', 'help.ticket', $ticket->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentFull($ticket->refresh(), true), 'Ticket updated');
    }

    /** Bulk triage for agents: per-item results, like the Node `POST /tickets/bulk`. */
    public function bulk(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['required', Rule::in(['change-status', 'change-priority', 'assign', 'resolve'])],
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['uuid', 'distinct'],
            'params' => ['nullable', 'array'],
            'params.status' => [Rule::requiredIf($request->input('action') === 'change-status'), 'nullable', Rule::in(array_map('strtolower', Ticket::STATUSES))],
            'params.priority' => [Rule::requiredIf($request->input('action') === 'change-priority'), 'nullable', Rule::in(array_map('strtolower', Ticket::PRIORITIES))],
            'params.assigneeId' => ['nullable', 'uuid', $this->tenantMember()],
        ]);
        $params = $data['params'] ?? [];
        $changes = match ($data['action']) {
            'change-status' => ['status' => $params['status']],
            'change-priority' => ['priority' => $params['priority']],
            'assign' => ['assigneeId' => $params['assigneeId'] ?? null],
            'resolve' => ['status' => 'resolved'],
        };

        $tickets = Ticket::whereIn('id', $data['ids'])->get()->keyBy('id');
        $errors = [];
        foreach ($data['ids'] as $id) {
            $ticket = $tickets->get($id);
            if ($ticket === null) {
                $errors[] = ['id' => $id, 'message' => 'Ticket not found.'];

                continue;
            }
            DB::transaction(fn () => $this->applyChanges($ticket, $changes));
            $this->audit->record('help', 'help.ticket', $ticket->id, 'UPDATE', ['bulk' => $data['action']]);
        }

        return ApiResponse::ok([
            'action' => $data['action'],
            'total' => count($data['ids']),
            'succeeded' => count($data['ids']) - count($errors),
            'failed' => count($errors),
            'errors' => $errors,
        ]);
    }

    public function comment(Request $request, string $id): JsonResponse
    {
        $ticket = $this->findVisible($id);
        $agent = $this->isAgent();
        $data = $request->validate([
            'body' => ['required', 'string', 'min:1', 'max:20000'],
            'internal' => ['sometimes', 'boolean'],
        ]);
        $internal = (bool) ($data['internal'] ?? false);
        if ($internal && ! $agent) {
            throw new AccessDeniedHttpException('Only agents can post internal notes.');
        }
        $user = $request->user();

        DB::transaction(function () use ($ticket, $data, $internal, $user) {
            TicketComment::create([
                'ticket_id' => $ticket->id,
                'author_id' => $user->id,
                'author_name' => $user->name,
                'body' => trim($data['body']),
                'internal' => $internal,
            ]);
            $isReporter = $ticket->reporter_id === $user->id;
            if (! $internal && ! $isReporter && $ticket->first_response_at === null) {
                $ticket->first_response_at = now();
            }
            if (! $internal && $isReporter && in_array($ticket->status, ['RESOLVED', 'CLOSED'], true)) {
                $this->log($ticket, 'status_changed', "{$ticket->status} → OPEN (reporter replied)");
                $ticket->forceFill(['status' => 'OPEN', 'resolved_at' => null, 'closed_at' => null]);
            }
            $ticket->touch();
            $ticket->save();
        });
        $this->audit->record('help', 'help.ticket', $ticket->id, 'COMMENT', ['internal' => $internal]);

        return ApiResponse::created(self::presentFull($ticket->refresh(), $agent), $internal ? 'Internal note added' : 'Reply posted');
    }

    // ── Categories ─────────────────────────────────────────────────────────

    public function categories(): JsonResponse
    {
        return ApiResponse::ok(TicketCategory::withCount('tickets')->orderBy('sort_order')->orderBy('name')->get()
            ->map(fn (TicketCategory $c) => ['id' => $c->id, 'name' => $c->name, 'ticketCount' => $c->tickets_count]));
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $name = $this->categoryName($request, null);
        $category = TicketCategory::create(['name' => $name, 'sort_order' => (int) TicketCategory::max('sort_order') + 1]);
        $this->audit->record('help', 'help.category', $category->id, 'CREATE');

        return ApiResponse::created(['id' => $category->id, 'name' => $category->name, 'ticketCount' => 0], 'Category added');
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        $category = TicketCategory::findOrFail($id);
        $category->update(['name' => $this->categoryName($request, $category)]);
        $this->audit->record('help', 'help.category', $category->id, 'UPDATE');

        return ApiResponse::ok(['id' => $category->id, 'name' => $category->name, 'ticketCount' => $category->tickets()->count()], 'Category renamed');
    }

    /** Tickets keep their history: deleting a category just uncategorises them. */
    public function destroyCategory(string $id): JsonResponse
    {
        $category = TicketCategory::findOrFail($id);
        $released = $category->tickets()->count();
        $category->delete();
        $this->audit->record('help', 'help.category', $id, 'DELETE', ['uncategorised' => $released]);

        return ApiResponse::ok(['uncategorised' => $released], 'Category deleted');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** @param array<string, mixed> $data */
    private function applyChanges(Ticket $ticket, array $data): void
    {
        if (array_key_exists('subject', $data)) {
            $ticket->subject = trim($data['subject']);
        }
        if (array_key_exists('body', $data)) {
            $ticket->body = $data['body'];
        }
        if (array_key_exists('tags', $data)) {
            $ticket->tags = self::cleanTags($data['tags'] ?? []);
        }
        if (array_key_exists('status', $data) && strtoupper($data['status']) !== $ticket->status) {
            $next = strtoupper($data['status']);
            $this->log($ticket, 'status_changed', "{$ticket->status} → {$next}");
            $ticket->status = $next;
            $ticket->resolved_at = match ($next) {
                'RESOLVED' => now(),
                'CLOSED' => $ticket->resolved_at ?? now(),
                default => null,
            };
            $ticket->closed_at = $next === 'CLOSED' ? now() : null;
        }
        if (array_key_exists('priority', $data) && strtoupper($data['priority']) !== $ticket->priority) {
            $next = strtoupper($data['priority']);
            $this->log($ticket, 'priority_changed', "{$ticket->priority} → {$next}");
            $ticket->priority = $next;
        }
        if (array_key_exists('categoryId', $data) && $data['categoryId'] !== $ticket->category_id) {
            $name = $data['categoryId'] ? TicketCategory::find($data['categoryId'])?->name : null;
            $this->log($ticket, 'category_changed', $name ?? 'Uncategorised');
            $ticket->category_id = $data['categoryId'];
        }
        if (array_key_exists('assigneeId', $data) && $data['assigneeId'] !== $ticket->assignee_id) {
            $name = $data['assigneeId'] ? User::find($data['assigneeId'])?->name : null;
            $this->log($ticket, $name ? 'assigned' : 'unassigned', $name);
            $ticket->assignee_id = $data['assigneeId'];
            $ticket->assignee_name = $name;
        }
        $ticket->save();
    }

    private function log(Ticket $ticket, string $action, ?string $detail): void
    {
        TicketActivity::create([
            'ticket_id' => $ticket->id,
            'action' => $action,
            'detail' => $detail !== null ? mb_substr($detail, 0, 300) : null,
            'actor_id' => request()->user()?->id,
            'actor_name' => request()->user()?->name,
        ]);
    }

    private function categoryName(Request $request, ?TicketCategory $current): string
    {
        $name = trim((string) $request->validate(['name' => ['required', 'string', 'min:2', 'max:80']])['name']);
        $taken = TicketCategory::whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->when($current, fn ($q) => $q->whereKeyNot($current->id))
            ->value('name');
        if ($taken !== null) {
            throw ValidationException::withMessages(['name' => "There is already a category called \"{$taken}\"."]);
        }

        return $name;
    }

    private function isAgent(): bool
    {
        return $this->allows('help.update');
    }

    private function visible(Builder $query): Builder
    {
        return $this->isAgent() ? $query : $query->where('reporter_id', request()->user()->id);
    }

    /** Another person's ticket is a 404 to a reporter: its existence is not theirs to know. */
    private function findVisible(string $id): Ticket
    {
        return $this->visible(Ticket::query())->findOrFail($id);
    }

    /** @param  list<string>  $tags  @return list<string> */
    private static function cleanTags(array $tags): array
    {
        $seen = [];
        foreach ($tags as $tag) {
            $tag = mb_strtolower(trim((string) $tag));
            if ($tag !== '' && ! in_array($tag, $seen, true)) {
                $seen[] = $tag;
            }
        }

        return $seen;
    }

    /** @return array<string, mixed> */
    public static function present(Ticket $t): array
    {
        return [
            'id' => $t->id,
            'number' => $t->number,
            'key' => 'TCK-'.$t->number,
            'subject' => $t->subject,
            'status' => strtolower($t->status),
            'priority' => strtolower($t->priority),
            'categoryId' => $t->category_id,
            'categoryName' => $t->category?->name,
            'reporterId' => $t->reporter_id,
            'reporterName' => $t->reporter_name,
            'assigneeId' => $t->assignee_id,
            'assigneeName' => $t->assignee_name,
            'tags' => $t->tags ?? [],
            'firstResponseAt' => $t->first_response_at?->toIso8601String(),
            'resolvedAt' => $t->resolved_at?->toIso8601String(),
            'closedAt' => $t->closed_at?->toIso8601String(),
            'createdAt' => $t->created_at?->toIso8601String(),
            'updatedAt' => $t->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentFull(Ticket $t, bool $agent): array
    {
        $comments = $t->comments()->when(! $agent, fn ($q) => $q->where('internal', false))->orderBy('created_at')->orderBy('id')->get();
        // Reporters see the conversation; the triage trail is for agents.
        $activity = $agent ? $t->activity()->latest('created_at')->latest('id')->limit(100)->get() : collect();

        return self::present($t->loadMissing('category')) + [
            'body' => $t->body,
            'comments' => $comments->map(fn (TicketComment $c) => [
                'id' => $c->id,
                'authorId' => $c->author_id,
                'authorName' => $c->author_name,
                'body' => $c->body,
                'internal' => $c->internal,
                'createdAt' => $c->created_at?->toIso8601String(),
            ])->values(),
            'activity' => $activity->map(fn (TicketActivity $a) => [
                'id' => $a->id,
                'action' => $a->action,
                'detail' => $a->detail,
                'actorName' => $a->actor_name,
                'createdAt' => $a->created_at?->toIso8601String(),
            ])->values(),
        ];
    }
}
