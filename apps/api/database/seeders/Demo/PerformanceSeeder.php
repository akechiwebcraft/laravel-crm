<?php

namespace Database\Seeders\Demo;

use App\Models\EmployeeReview;
use App\Models\EmployeeTimelineEvent;
use App\Models\Goal;
use App\Models\GoalCheckin;
use App\Models\ReviewCycle;
use App\Models\ReviewForm;
use Illuminate\Database\Seeder;

/** Goals with check-ins, one finished review cycle and one in progress. */
class PerformanceSeeder extends Seeder
{
    /** key => owner, title, status, progress, weight, due offset, parent, check-ins[days ago, progress, note] */
    private const GOALS = [
        'revenue' => ['owner', 'Grow yearly revenue by 25%', 'ACTIVE', 55, 5, 120, null, [[60, 30, 'Two large projects signed.'], [15, 55, 'On track after the clinic deal.']]],
        'pipeline' => ['priya', 'Keep a healthy pipeline', 'ACTIVE', 60, 4, 90, 'revenue', [[20, 60, 'Three proposals are out.']]],
        'newclients' => ['arjun', 'Win three new customers', 'ACTIVE', 33, 3, 100, 'pipeline', [[25, 33, 'First one signed.']]],
        'release' => ['neha', 'Release the storefront on time', 'ACTIVE', 65, 4, 25, null, [[7, 65, 'Checkout is in progress.']]],
        'react' => ['rohan', 'Lead one front-end feature', 'COMPLETED', 100, 2, -20, null, [[40, 50, 'Search is half done.'], [21, 100, 'Search filters are live.']]],
        'response' => ['vikram', 'First reply within four hours', 'ACTIVE', 70, 3, 60, null, [[10, 70, 'Average is now five hours.']]],
    ];

    public function run(DemoWorld $world): void
    {
        $goals = [];
        foreach (self::GOALS as $key => [$who, $title, $status, $progress, $weight, $due, $parent, $checkins]) {
            $goals[$key] = Goal::create([
                'user_id' => $world->id($who), 'owner_name' => $world->name($who), 'parent_id' => $parent ? $goals[$parent]->id : null, 'title' => $title,
                'status' => $status, 'progress' => $progress, 'weight' => $weight, 'due_date' => $world->day($due), 'created_by' => $world->id($who), 'created_at' => $world->at(-70),
            ]);
            foreach ($checkins as [$age, $value, $note]) {
                GoalCheckin::create(['goal_id' => $goals[$key]->id, 'author_id' => $world->id($who), 'author_name' => $world->name($who), 'progress' => $value, 'note' => $note, 'created_at' => $world->at(-$age)]);
            }
        }

        $closed = ReviewCycle::create([
            'name' => 'Spring review', 'period_start' => $world->day(-300), 'period_end' => $world->day(-120), 'self_due' => $world->day(-110), 'manager_due' => $world->day(-100),
            'status' => 'CLOSED', 'opened_at' => $world->at(-120), 'closed_at' => $world->at(-95),
        ]);
        // about, manager, self rating, manager rating, goals met %, summary
        foreach ([['rohan', 'neha', 4, 4, 85, 'Reliable, and growing quickly in front-end work.'], ['arjun', 'priya', 3, 4, 75, 'Strong with customers. Forecasts can be sharper.'], ['sara', 'neha', 4, 5, 95, 'Raised the quality of every screen we ship.']] as [$who, $manager, $self, $rating, $goalsMet, $summary]) {
            $this->form($world, $closed, $who, $who, 'SELF', $self, 'A good half-year with clear progress.', -112);
            $this->form($world, $closed, $who, $manager, 'MANAGER', $rating, $summary, -102);
            EmployeeReview::create([
                'employee_id' => $world->employees[$who]->id, 'period' => $closed->name, 'rating' => $rating, 'goals_met' => $goalsMet, 'summary' => $summary,
                'reviewer_id' => $world->id($manager), 'reviewer_name' => $world->name($manager), 'created_at' => $closed->closed_at,
            ]);
            EmployeeTimelineEvent::create(['employee_id' => $world->employees[$who]->id, 'action' => 'review', 'title' => "Performance review: {$closed->name}", 'detail' => "Rated {$rating} / 5", 'date' => $closed->closed_at, 'actor_id' => $world->id($manager)]);
            $world->employees[$who]->forceFill(['rating' => $rating])->save();
        }

        $open = ReviewCycle::create([
            'name' => 'Year-end review', 'period_start' => $world->day(-119), 'period_end' => $world->day(-5), 'self_due' => $world->day(10), 'manager_due' => $world->day(20),
            'status' => 'OPEN', 'opened_at' => $world->at(-4),
        ]);
        $this->form($world, $open, 'priya', 'priya', 'SELF', 4, 'Happy with the pipeline, less so with my reporting.', -1);
        $this->form($world, $open, 'priya', 'owner', 'MANAGER');
        $this->form($world, $open, 'neha', 'neha', 'SELF');
        $this->form($world, $open, 'neha', 'owner', 'MANAGER');
        $this->form($world, $open, 'rohan', 'rohan', 'SELF');
        $this->form($world, $open, 'rohan', 'neha', 'MANAGER');
    }

    /** A submitted form when a rating is given, otherwise one still to be written. */
    private function form(DemoWorld $world, ReviewCycle $cycle, string $subject, string $reviewer, string $type, ?int $rating = null, ?string $summary = null, int $day = 0): void
    {
        ReviewForm::create([
            'cycle_id' => $cycle->id, 'subject_id' => $world->id($subject), 'subject_name' => $world->name($subject), 'reviewer_id' => $world->id($reviewer),
            'reviewer_name' => $world->name($reviewer), 'type' => $type, 'status' => $rating ? 'SUBMITTED' : 'PENDING', 'rating' => $rating,
            'strengths' => $rating ? 'Dependable and helpful.' : null, 'improvements' => $rating ? 'Share progress earlier.' : null, 'summary' => $summary,
            'submitted_at' => $rating ? $world->at($day) : null,
        ]);
    }
}
