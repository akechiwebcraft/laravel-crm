<?php

namespace Database\Seeders\Demo;

use App\Models\Announcement;
use App\Models\AnnouncementAck;
use App\Models\Asset;
use App\Models\AssetAssignment;
use App\Models\ExpenseItem;
use App\Models\ExpenseReport;
use App\Models\PolicyAck;
use App\Models\WorkplacePolicy;
use Illuminate\Database\Seeder;

/** Assets, announcements, policies and expense claims. */
class WorkplaceSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        // name, category, make, model, cost, status, assigned to
        $assets = [
            ['Laptop 14"', 'Laptop', 'Example', 'L14', 1_150_00, 'ASSIGNED', 'rohan'],
            ['Laptop 16"', 'Laptop', 'Example', 'L16', 1_900_00, 'ASSIGNED', 'owner'],
            ['Drawing tablet', 'Accessory', 'Example', 'T1', 320_00, 'ASSIGNED', 'sara'],
            ['Meeting room projector', 'Office', 'Example', 'P200', 640_00, 'MAINTENANCE', null],
            ['Spare monitor', 'Monitor', 'Example', 'M27', 280_00, 'AVAILABLE', null],
        ];
        foreach ($assets as $i => [$name, $category, $make, $model, $cost, $status, $who]) {
            $asset = Asset::create([
                'name' => $name, 'asset_tag' => sprintf('AST-%03d', $i + 1), 'category' => $category, 'make' => $make, 'model' => $model, 'serial_number' => sprintf('SAMPLE-%04d', $i + 1),
                'purchase_date' => $world->day(-260 + $i * 10), 'purchase_cost_cents' => $cost, 'currency' => 'USD', 'status' => $status,
            ]);
            if ($who) {
                AssetAssignment::create(['asset_id' => $asset->id, 'employee_id' => $world->employees[$who]->id, 'assigned_at' => $world->at(-200 + $i * 5), 'condition' => 'New']);
            }
        }

        // title, body, department, needs reading, published (days ago), expires (offset), read by
        $announcements = [
            ['Year-end review has started', 'Please write your self review. Your manager\'s part follows after that.', null, true, 4, 25, ['priya', 'rohan']],
            ['Office closed on public holidays', 'The holiday list is under Leave.', null, false, 18, null, []],
            ['New price list', 'Use the new price list for every proposal from now on.', 'Sales', false, 9, null, []],
        ];
        foreach ($announcements as [$title, $body, $department, $ack, $age, $expires, $readers]) {
            $announcement = Announcement::create([
                'title' => $title, 'body' => $body, 'department_id' => $department ? $world->departments[$department]->id : null, 'requires_ack' => $ack, 'published_at' => $world->at(-$age),
                'expires_at' => $expires ? $world->day($expires) : null, 'author_id' => $world->id('meera'), 'author_name' => $world->name('meera'), 'created_at' => $world->at(-$age),
            ]);
            foreach ($readers as $who) {
                AnnouncementAck::create(['announcement_id' => $announcement->id, 'user_id' => $world->id($who), 'acked_at' => $world->at(-$age + 1)]);
            }
        }

        $policies = [
            ['Working from home', 'HR', 2, "## Working from home\n\nYou may work from home up to three days a week. Agree on the days with your manager.\n\nThis is sample text: replace it with your own policy.", true, ['priya', 'neha', 'rohan', 'sara']],
            ['Laptop and password rules', 'IT', 1, "## Keep your laptop safe\n\n- Lock the screen when you leave your desk.\n- Never share your password.\n- Report a lost laptop straight away.\n\nThis is sample text: replace it with your own policy.", true, ['neha', 'vikram']],
        ];
        foreach ($policies as [$title, $category, $version, $content, $ack, $readers]) {
            $policy = WorkplacePolicy::create([
                'title' => $title, 'category' => $category, 'version' => $version, 'content' => $content, 'requires_ack' => $ack, 'effective_at' => $world->day(-60),
                'published_at' => $world->at(-65), 'author_id' => $world->id('meera'), 'created_at' => $world->at(-65),
            ]);
            foreach ($readers as $who) {
                PolicyAck::create(['policy_id' => $policy->id, 'user_id' => $world->id($who), 'version' => $version, 'acked_at' => $world->at(-58)]);
            }
        }

        // who, title, status, note, items[description, category, amount, days ago]
        $claims = [
            ['arjun', 'Client visit in Delhi', 'SUBMITTED', null, [['Train ticket', 'Travel', 42_00, 8], ['Hotel, one night', 'Accommodation', 95_00, 8], ['Dinner with the client', 'Meals', 38_50, 8]]],
            ['priya', 'Retail trade fair', 'REIMBURSED', 'Thanks for the clear receipts.', [['Entry ticket', 'Events', 60_00, 45], ['Taxi', 'Travel', 14_00, 45]]],
            ['rohan', 'Technical books', 'APPROVED', null, [['Two books', 'Learning', 72_00, 15]]],
            ['sara', 'Sketch material', 'REJECTED', 'Please order this through the office.', [['Paper and pens', 'Office', 26_00, 20]]],
            ['owner', 'Customer lunch', 'DRAFT', null, [['Lunch with Cobalt Finance', 'Meals', 54_00, 2]]],
        ];
        foreach ($claims as [$who, $title, $status, $note, $items]) {
            $age = $items[0][3];
            $decided = in_array($status, ['APPROVED', 'REJECTED', 'REIMBURSED'], true);
            $report = ExpenseReport::create([
                'user_id' => $world->id($who), 'owner_name' => $world->name($who), 'title' => $title, 'status' => $status, 'currency' => 'USD', 'total_cents' => array_sum(array_column($items, 2)),
                'submitted_at' => $status === 'DRAFT' ? null : $world->at(-$age + 2), 'decided_by' => $decided ? $world->id('owner') : null, 'decided_by_name' => $decided ? $world->name('owner') : null,
                'decided_at' => $decided ? $world->at(-$age + 4) : null, 'decision_note' => $note, 'reimbursed_at' => $status === 'REIMBURSED' ? $world->at(-$age + 10) : null, 'created_at' => $world->at(-$age + 1),
            ]);
            foreach ($items as [$description, $category, $amount, $spent]) {
                ExpenseItem::create(['report_id' => $report->id, 'description' => $description, 'category' => $category, 'amount_cents' => $amount, 'expense_date' => $world->day(-$spent)]);
            }
        }
    }
}
