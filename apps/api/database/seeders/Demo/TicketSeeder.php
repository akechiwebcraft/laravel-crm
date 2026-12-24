<?php

namespace Database\Seeders\Demo;

use App\Models\Ticket;
use App\Models\TicketActivity;
use App\Models\TicketCategory;
use App\Models\TicketComment;
use Illuminate\Database\Seeder;

/** Help desk: categories, tickets in every state, replies and internal notes. */
class TicketSeeder extends Seeder
{
    /** subject, body, category, status, priority, reporter, assignee, created (days ago), tags, replies[who, text, internal] */
    private const TICKETS = [
        ['Cannot open the expenses page', 'It keeps loading and then shows an error.', 'IT', 'OPEN', 'HIGH', 'arjun', 'vikram', 1, ['browser'], [['vikram', 'Which browser are you using?', false], ['vikram', 'Could be the old cached version, check with them.', true]]],
        ['New laptop request', 'My current one restarts by itself.', 'IT', 'PENDING', 'MEDIUM', 'rohan', 'vikram', 5, ['hardware'], [['vikram', 'Ordered. It should arrive next week.', false]]],
        ['Payslip shows the wrong address', 'I moved last month.', 'HR', 'RESOLVED', 'LOW', 'sara', 'meera', 12, ['payroll'], [['meera', 'Updated, please check your next payslip.', false]]],
        ['VPN disconnects every hour', null, 'IT', 'CLOSED', 'URGENT', 'neha', 'vikram', 25, ['network'], [['vikram', 'We changed the timeout. Is it stable now?', false], ['neha', 'Yes, no more disconnects.', false]]],
        ['Air conditioning in meeting room 2', 'It is far too cold.', 'Office', 'OPEN', 'LOW', 'priya', null, 2, ['facilities'], []],
        ['Access to the finance reports', 'I need to see last quarter\'s invoices.', 'IT', 'OPEN', 'MEDIUM', 'owner', 'vikram', 3, ['access'], [['vikram', 'I will set this up today.', false]]],
    ];

    public function run(DemoWorld $world): void
    {
        $categories = [];
        foreach (['IT', 'HR', 'Office', 'Finance'] as $i => $name) {
            $categories[$name] = TicketCategory::create(['name' => $name, 'sort_order' => ($i + 1) * 10])->id;
        }

        // Oldest first, so ticket numbers follow the order they came in.
        $tickets = collect(self::TICKETS)->sortByDesc(fn (array $t) => $t[7])->values();
        foreach ($tickets as $i => [$subject, $body, $category, $status, $priority, $reporter, $assignee, $age, $tags, $replies]) {
            $settled = in_array($status, ['RESOLVED', 'CLOSED'], true);
            $ticket = Ticket::create([
                'number' => $i + 1, 'reporter_id' => $world->id($reporter), 'reporter_name' => $world->name($reporter), 'subject' => $subject, 'body' => $body,
                'status' => $status, 'priority' => $priority, 'category_id' => $categories[$category],
                'assignee_id' => $assignee ? $world->id($assignee) : null, 'assignee_name' => $assignee ? $world->name($assignee) : null, 'tags' => $tags,
                'first_response_at' => $replies ? $world->at(-$age, 11) : null, 'resolved_at' => $settled ? $world->at(-$age + 1, 16) : null,
                'closed_at' => $status === 'CLOSED' ? $world->at(-$age + 3, 10) : null, 'created_at' => $world->at(-$age, 9),
            ]);
            foreach ($replies as $n => [$who, $text, $internal]) {
                TicketComment::create(['ticket_id' => $ticket->id, 'author_id' => $world->id($who), 'author_name' => $world->name($who), 'body' => $text, 'internal' => $internal, 'created_at' => $world->at(-$age, 11 + $n)]);
            }

            $log = fn (string $action, string $by, ?string $detail, $at) => TicketActivity::create([
                'ticket_id' => $ticket->id, 'actor_id' => $world->id($by), 'actor_name' => $world->name($by), 'action' => $action, 'detail' => $detail, 'created_at' => $at,
            ]);
            $log('created', $reporter, null, $world->at(-$age, 9));
            if ($assignee) {
                $log('assigned', $assignee, $world->name($assignee), $world->at(-$age, 10));
            }
            if ($status !== 'OPEN') {
                $log('status_changed', $assignee, "OPEN → {$status}", $settled ? $world->at(-$age + 1, 16) : $world->at(-$age, 12));
            }
        }
    }
}
