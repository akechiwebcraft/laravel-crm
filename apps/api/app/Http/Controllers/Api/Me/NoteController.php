<?php

namespace App\Http\Controllers\Api\Me;

use App\Http\Controllers\Api\ApiController;
use App\Models\Note;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Personal sticky notes (ops-service Note). Private to their owner: another
 * person's note is a 404. Ordering is moved one step at a time (keyboard
 * friendly) instead of drag-and-drop positions.
 */
class NoteController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $notes = Note::where('user_id', $request->user()->id)
            ->where('archived', $request->boolean('archived'))
            ->orderBy('position')->orderBy('created_at')
            ->get();

        return ApiResponse::ok($notes->map(self::present(...))->values());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(false));
        $userId = $request->user()->id;
        $note = DB::transaction(function () use ($data, $userId) {
            // New notes go first.
            Note::where('user_id', $userId)->where('archived', false)->increment('position');

            return Note::create($this->columns($data) + ['user_id' => $userId, 'position' => 0, 'text' => '']);
        });
        $this->audit->record('notes', 'notes.note', $note->id, 'CREATE');

        return ApiResponse::created(self::present($note->refresh()), 'Note added');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $note = $this->own($request, $id);
        $this->assertNotStale($note, $request);
        $note->update($this->columns($request->validate($this->rules(true))));
        $this->audit->record('notes', 'notes.note', $note->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($note), 'Note saved');
    }

    /** Swap with the neighbour above (-1) or below (+1). */
    public function move(Request $request, string $id): JsonResponse
    {
        $by = (int) $request->validate(['direction' => ['required', Rule::in([-1, 1, '-1', '1'])]])['direction'];
        $note = $this->own($request, $id);
        DB::transaction(function () use ($note, $by) {
            $list = Note::where('user_id', $note->user_id)->where('archived', $note->archived)
                ->orderBy('position')->orderBy('created_at')->lockForUpdate()->get()->values();
            $index = $list->search(fn (Note $n) => $n->id === $note->id);
            $target = $index + $by;
            if ($target < 0 || $target >= $list->count()) {
                return;
            }
            $ordered = $list->all();
            [$ordered[$index], $ordered[$target]] = [$ordered[$target], $ordered[$index]];
            foreach ($ordered as $position => $n) {
                if ($n->position !== $position) {
                    $n->forceFill(['position' => $position])->save();
                }
            }
        });

        return $this->index($request->merge(['archived' => $note->archived]));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $note = $this->own($request, $id);
        $note->delete();
        $this->audit->record('notes', 'notes.note', $note->id, 'DELETE');

        return ApiResponse::ok(null, 'Note deleted');
    }

    private function own(Request $request, string $id): Note
    {
        return Note::where('user_id', $request->user()->id)->findOr($id, fn () => throw new NotFoundHttpException('Note not found.'));
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial): array
    {
        return [
            // An empty note is allowed: the board adds a blank card and you type into it.
            'text' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'color' => ['sometimes', Rule::in(Note::COLORS)],
            'category' => ['sometimes', 'string', 'max:40'],
            'status' => ['sometimes', 'string'],
            'archived' => ['sometimes', 'boolean'],
            'order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function columns(array $data): array
    {
        $columns = $this->toColumns($data, ['text' => 'text', 'color' => 'color', 'category' => 'category', 'status' => 'status', 'archived' => 'archived', 'order' => 'position']);
        if (array_key_exists('text', $columns)) {
            $columns['text'] = (string) $columns['text'];
        }
        if (isset($columns['status']) && ! in_array($columns['status'], Note::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Status must be not started, in progress or done.']);
        }
        if (isset($columns['category'])) {
            $columns['category'] = trim($columns['category']) ?: 'General';
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private static function present(Note $n): array
    {
        return [
            'id' => $n->id,
            'text' => $n->text,
            'color' => $n->color,
            'category' => $n->category,
            'status' => strtolower($n->status),
            'archived' => $n->archived,
            'position' => $n->position,
            'createdAt' => $n->created_at?->toIso8601String(),
            'updatedAt' => $n->updated_at?->toIso8601String(),
        ];
    }
}
