<?php

namespace App\Support;

use App\Models\AttendanceRegularization;
use App\Models\LeaveRequest;
use App\Models\Notification;
use App\Models\NotificationMute;
use App\Models\Task;
use App\Models\TaskComment;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\Timesheet;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * In-app notifications, raised from model events so every path that changes
 * a record (single edit, bulk action, board move) notifies the same way.
 *
 * Never notifies the person who caused the change, and respects mutes.
 * Like auditing, a failed notification never breaks the request.
 */
final class Notifier
{
    public static function register(): void
    {
        Task::saved(function (Task $task) {
            $link = "/tasks?task={$task->id}";
            if ($task->assignee_id && ($task->wasRecentlyCreated || $task->wasChanged('assignee_id'))) {
                self::send($task->assignee_id, 'task', "Assigned to you: TASK-{$task->number} {$task->title}", null, $link);
            }
            if ($task->wasRecentlyCreated || ! $task->wasChanged('status') || $task->status !== 'done') {
                return;
            }
            // Done: tell its watchers, and tell whoever was waiting on it once nothing else blocks them.
            foreach ($task->watcherIds() as $userId) {
                self::send($userId, 'task', "Done: TASK-{$task->number} {$task->title}", null, $link);
            }
            foreach ($task->blocking()->get() as $waiting) {
                if ($waiting->status !== 'done' && ! $waiting->blockers()->where('status', '!=', 'done')->exists()) {
                    self::send($waiting->assignee_id, 'task', "Unblocked: TASK-{$waiting->number} {$waiting->title}", "TASK-{$task->number} is done, nothing else is in the way.", "/tasks?task={$waiting->id}");
                }
            }
        });

        TaskComment::created(function (TaskComment $comment) {
            $task = Task::find($comment->task_id);
            if ($task === null) {
                return;
            }
            if ($comment->author_id) {
                $task->watch($comment->author_id); // commenting follows the task
            }
            foreach ($task->watcherIds() as $userId) {
                if ($userId !== $comment->author_id) {
                    self::send($userId, 'task', "New comment on TASK-{$task->number} {$task->title}", mb_strimwidth($comment->body, 0, 200, '…'), "/tasks?task={$task->id}");
                }
            }
        });

        Ticket::saved(function (Ticket $ticket) {
            if ($ticket->assignee_id && ($ticket->wasRecentlyCreated || $ticket->wasChanged('assignee_id'))) {
                self::send($ticket->assignee_id, 'ticket', "Ticket TCK-{$ticket->number} assigned to you", $ticket->subject, "/help/tickets/{$ticket->id}");
            }
            if (! $ticket->wasRecentlyCreated && $ticket->wasChanged('status') && in_array($ticket->status, ['RESOLVED', 'CLOSED'], true)) {
                self::send($ticket->reporter_id, 'ticket', "Your ticket TCK-{$ticket->number} was ".strtolower($ticket->status), $ticket->subject, "/help/tickets/{$ticket->id}");
            }
        });

        TicketComment::created(function (TicketComment $comment) {
            $ticket = Ticket::find($comment->ticket_id);
            if ($ticket === null) {
                return;
            }
            $title = "New reply on TCK-{$ticket->number}";
            $body = mb_strimwidth($comment->body, 0, 200, '…');
            $link = "/help/tickets/{$ticket->id}";
            // Internal notes are for agents: never tell the reporter.
            if (! $comment->internal && $ticket->reporter_id !== $comment->author_id) {
                self::send($ticket->reporter_id, 'ticket', $title, $body, $link);
            }
            if ($ticket->assignee_id && $ticket->assignee_id !== $ticket->reporter_id) {
                self::send($ticket->assignee_id, 'ticket', $comment->internal ? "Internal note on TCK-{$ticket->number}" : $title, $body, $link);
            }
        });

        Timesheet::updated(function (Timesheet $t) {
            if ($t->wasChanged('status') && in_array($t->status, ['APPROVED', 'REJECTED'], true)) {
                self::send($t->user_id, 'timesheet', 'Your timesheet for the week of '.$t->period_start->format('M j').' was '.strtolower($t->status), $t->decision_note, '/timesheets?date='.$t->period_start->toDateString());
            }
        });

        LeaveRequest::updated(function (LeaveRequest $r) {
            if ($r->wasChanged('status') && in_array($r->status, ['APPROVED', 'REJECTED'], true)) {
                self::send($r->user_id, 'leave', 'Your leave from '.$r->start_date->format('M j').' was '.strtolower($r->status), $r->decision_note, '/leave');
            }
        });

        AttendanceRegularization::updated(function (AttendanceRegularization $r) {
            if ($r->wasChanged('status') && in_array($r->status, ['APPROVED', 'REJECTED'], true)) {
                self::send($r->user_id, 'attendance', 'Your attendance correction for '.$r->date->format('M j').' was '.strtolower($r->status), $r->decision_note, '/attendance');
            }
        });
    }

    public static function send(?string $userId, string $category, string $title, ?string $body = null, ?string $link = null): void
    {
        try {
            $actor = request()->user();
            if ($userId === null || $userId === $actor?->getKey()) {
                return;
            }
            if (NotificationMute::where('user_id', $userId)->where('category', $category)->exists()) {
                return;
            }
            Notification::create([
                'user_id' => $userId,
                'category' => $category,
                'title' => mb_strimwidth($title, 0, 200, '…'),
                'body' => $body === null ? null : mb_strimwidth($body, 0, 500, '…'),
                'link' => $link,
                'actor_name' => $actor?->name,
            ]);
        } catch (Throwable $e) {
            Log::warning('notification failed', ['category' => $category, 'error' => $e->getMessage()]);
        }
    }
}
