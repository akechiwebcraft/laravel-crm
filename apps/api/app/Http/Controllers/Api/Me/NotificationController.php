<?php

namespace App\Http\Controllers\Api\Me;

use App\Http\Controllers\Api\ApiController;
use App\Models\Notification;
use App\Models\NotificationMute;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** The caller's own in-app notifications. Nobody reads anyone else's. */
class NotificationController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $query = Notification::where('user_id', $request->user()->id);
        if ($request->boolean('unread')) {
            $query->whereNull('read_at');
        }
        if (in_array($category = $request->query('category'), Notification::CATEGORIES, true)) {
            $query->where('category', $category);
        }
        $query->latest('created_at')->latest('id');
        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        return ApiResponse::ok(['count' => Notification::where('user_id', $request->user()->id)->whereNull('read_at')->count()]);
    }

    public function markRead(Request $request, string $id): JsonResponse
    {
        $n = Notification::where('user_id', $request->user()->id)->findOrFail($id);
        $n->read_at ??= now();
        $n->save();

        return ApiResponse::ok(self::present($n), 'Marked as read');
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $count = Notification::where('user_id', $request->user()->id)->whereNull('read_at')->update(['read_at' => now()]);

        return ApiResponse::ok(['updated' => $count], $count ? "{$count} marked as read" : 'Nothing unread');
    }

    public function preferences(Request $request): JsonResponse
    {
        $muted = NotificationMute::where('user_id', $request->user()->id)->pluck('category')->all();

        return ApiResponse::ok(array_map(fn (string $c) => ['category' => $c, 'enabled' => ! in_array($c, $muted, true)], Notification::CATEGORIES));
    }

    public function setPreference(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category' => ['required', Rule::in(Notification::CATEGORIES)],
            'enabled' => ['required', 'boolean'],
        ]);
        $userId = $request->user()->id;
        DB::transaction(function () use ($data, $userId) {
            NotificationMute::where('user_id', $userId)->where('category', $data['category'])->delete();
            if (! $data['enabled']) {
                NotificationMute::create(['user_id' => $userId, 'category' => $data['category']]);
            }
        });
        $this->audit->record('notification', 'notification.preference', null, 'UPDATE', $data);

        return $this->preferences($request);
    }

    /** @return array<string, mixed> */
    private static function present(Notification $n): array
    {
        return [
            'id' => $n->id,
            'category' => $n->category,
            'title' => $n->title,
            'body' => $n->body,
            'link' => $n->link,
            'actorName' => $n->actor_name,
            'readAt' => $n->read_at?->toIso8601String(),
            'createdAt' => $n->created_at?->toIso8601String(),
        ];
    }
}
