<?php

namespace App\Http\Controllers\Api\Projects;

use App\Http\Controllers\Api\ApiController;
use App\Models\ProjectRequest;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Project requests (project-service ProjectRequest): read side, as the
 * original CRM's /project-requests page and home dashboard use it.
 */
class ProjectRequestController extends ApiController
{
    private const SORTABLE = [
        'title' => 'title', 'status' => 'status', 'priority' => 'priority', 'budget' => 'budget_cents',
        'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = ProjectRequest::query();
        $status = strtoupper((string) preg_replace('/[\s-]+/', '_', (string) $request->query('status')));
        if (in_array($status, ProjectRequest::STATUSES, true)) {
            $query->where('status', $status);
        }
        $this->applySearch($query, $request->query('search'), ['title', 'description']);
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Submitted or in review, oldest first (at most 100). */
    public function pending(): JsonResponse
    {
        $items = ProjectRequest::whereIn('status', ProjectRequest::PENDING)
            ->orderBy('created_at')->orderBy('id')
            ->limit(100)->get()->map(self::present(...))->values();

        return ApiResponse::ok($items);
    }

    /** @return array<string, mixed> */
    public static function present(ProjectRequest $r): array
    {
        return [
            'id' => $r->id,
            'title' => $r->title,
            'description' => $r->description,
            'status' => strtolower($r->status),
            'priority' => $r->priority,
            'department' => $r->department,
            'requestedById' => $r->requested_by_id,
            'requestedBy' => $r->requested_by,
            'budgetCents' => $r->budget_cents,
            'currency' => $r->currency,
            'decidedBy' => $r->decided_by,
            'decidedAt' => $r->decided_at?->toIso8601String(),
            'decisionNote' => $r->decision_note,
            'projectId' => $r->project_id,
            'createdAt' => $r->created_at?->toIso8601String(),
            'updatedAt' => $r->updated_at?->toIso8601String(),
        ];
    }
}
