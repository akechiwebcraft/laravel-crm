<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

class Task extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    /**
     * Board columns. `done` marks the task complete. Fixed for now; the Node
     * version lets tenants configure them (TaskStatusColumn).
     */
    public const COLUMNS = [
        ['key' => 'backlog', 'label' => 'Backlog', 'category' => 'TODO'],
        ['key' => 'todo', 'label' => 'To do', 'category' => 'TODO'],
        ['key' => 'in_progress', 'label' => 'In progress', 'category' => 'IN_PROGRESS'],
        ['key' => 'review', 'label' => 'In review', 'category' => 'IN_PROGRESS'],
        ['key' => 'done', 'label' => 'Done', 'category' => 'DONE'],
    ];

    public const TYPES = ['STORY', 'TASK', 'BUG'];

    public const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

    protected $fillable = [
        'title', 'description', 'type', 'priority', 'project_id', 'assignee_id', 'assignee_name',
        'story_points', 'start_date', 'due_date', 'labels', 'created_by',
    ];

    protected $attributes = ['type' => 'TASK', 'status' => 'todo', 'position' => 0];

    protected function casts(): array
    {
        return [
            'number' => 'integer',
            'story_points' => 'integer',
            'position' => 'integer',
            'start_date' => 'date',
            'due_date' => 'date',
            'completed_at' => 'datetime',
            'labels' => 'array',
        ];
    }

    /** @return list<string> */
    public static function columnKeys(): array
    {
        return array_column(self::COLUMNS, 'key');
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function checklist(): HasMany
    {
        return $this->hasMany(TaskChecklistItem::class)->orderBy('position');
    }

    public function comments(): HasMany
    {
        return $this->hasMany(TaskComment::class);
    }

    /** Tasks that must be done before this one (soft-deleted ones drop out). */
    public function blockers(): BelongsToMany
    {
        return $this->belongsToMany(Task::class, 'task_dependencies', 'task_id', 'blocked_by_id');
    }

    /** Tasks waiting on this one. */
    public function blocking(): BelongsToMany
    {
        return $this->belongsToMany(Task::class, 'task_dependencies', 'blocked_by_id', 'task_id');
    }

    public function watchers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'task_watchers');
    }

    /** Start watching; a no-op when already watching. */
    public function watch(string $userId): void
    {
        DB::table('task_watchers')->insertOrIgnore([
            'tenant_id' => $this->tenant_id,
            'task_id' => $this->id,
            'user_id' => $userId,
            'created_at' => now(),
        ]);
    }

    /** @return list<string> */
    public function watcherIds(): array
    {
        return DB::table('task_watchers')->where('task_id', $this->id)->pluck('user_id')->all();
    }

    protected static function booted(): void
    {
        // The creator and whoever it is assigned to follow it from then on.
        static::saved(function (Task $task) {
            if ($task->wasRecentlyCreated && $task->created_by) {
                $task->watch($task->created_by);
            }
            if ($task->assignee_id && ($task->wasRecentlyCreated || $task->wasChanged('assignee_id'))) {
                $task->watch($task->assignee_id);
            }
        });
    }
}
