<?php

namespace Database\Seeders\Demo;

use App\Models\Candidate;
use App\Models\Interview;
use App\Models\Offer;
use App\Models\Requisition;
use Illuminate\Database\Seeder;

/** Open positions, candidates in every stage, interviews and an offer. */
class RecruitmentSeeder extends Seeder
{
    /** position, first, last, stage, source, current company, current title */
    private const CANDIDATES = [
        ['backend', 'Aditi', 'Chopra', 'INTERVIEW', 'referral', 'Vertex Labs', 'Backend Developer'],
        ['backend', 'Manav', 'Shetty', 'SCREENING', 'job board', 'Pinecone Foods', 'PHP Developer'],
        ['backend', 'Kabir', 'Anand', 'NEW', 'web', null, 'Graduate'],
        ['backend', 'Leena', 'Dutta', 'REJECTED', 'job board', 'Coastal Tours', 'Web Developer'],
        ['support', 'Joseph', 'Mathew', 'OFFER', 'referral', 'Riverside Hotels', 'Support Agent'],
        ['support', 'Reema', 'Shah', 'WITHDRAWN', 'web', 'Skyline Realty', 'Support Agent'],
    ];

    public function run(DemoWorld $world): void
    {
        $open = fn (string $title, string $department, string $location, string $status, string $priority, string $manager, int $min, int $max, int $age) => Requisition::create([
            'title' => $title, 'department_id' => $world->departments[$department]->id, 'location' => $location, 'status' => $status, 'priority' => $priority,
            'description' => "We are looking for a {$title} to join our {$department} team.", 'salary_min_cents' => $min, 'salary_max_cents' => $max, 'currency' => 'USD',
            'hiring_manager_id' => $world->id($manager), 'hiring_manager_name' => $world->name($manager),
            'closed_at' => $status === 'CLOSED' ? $world->at(-$age + 40) : null, 'created_at' => $world->at(-$age),
        ]);
        $positions = [
            'backend' => $open('Backend Developer', 'Engineering', 'Bengaluru', 'OPEN', 'HIGH', 'neha', 24_000_00, 36_000_00, 35),
            'support' => $open('Support Specialist', 'Support', 'Hyderabad', 'OPEN', 'MEDIUM', 'vikram', 12_000_00, 18_000_00, 28),
            'fullstack' => $open('Full-stack Developer', 'Engineering', 'Bengaluru', 'CLOSED', 'HIGH', 'neha', 24_000_00, 34_000_00, 470),
        ];

        $candidates = [];
        foreach (self::CANDIDATES as $i => [$position, $first, $last, $stage, $source, $company, $title]) {
            $candidates[$first] = Candidate::create([
                'requisition_id' => $positions[$position]->id, 'first_name' => $first, 'last_name' => $last, 'email' => strtolower($first).'.'.strtolower($last).'@candidate.test',
                'current_company' => $company, 'current_title' => $title, 'stage' => $stage, 'source' => $source, 'created_at' => $world->at(-22 + $i),
            ]);
        }
        $rohan = $world->employees['rohan'];
        Candidate::create([
            'requisition_id' => $positions['fullstack']->id, 'first_name' => $rohan->first_name, 'last_name' => $rohan->last_name, 'email' => $rohan->email,
            'stage' => 'HIRED', 'source' => 'referral', 'employee_id' => $rohan->id, 'created_at' => $world->at(-460),
        ]);

        // candidate, interviewer, when, type, rating, recommendation, feedback (no rating = still to come)
        $interviews = [
            ['Aditi', 'neha', $world->at(-5, 11), 'TECHNICAL', 4, 'HIRE', 'Clear thinking, and good questions about our data model.'],
            ['Aditi', 'owner', $world->workday($world->day(3))->setTime(15, 0), 'CULTURE', null, null, null],
            ['Manav', 'rohan', $world->workday($world->day(4))->setTime(11, 0), 'TECHNICAL', null, null, null],
            ['Joseph', 'vikram', $world->at(-9, 14), 'PANEL', 5, 'HIRE', 'Calm and friendly in the role play.'],
            ['Leena', 'neha', $world->at(-12, 10), 'TECHNICAL', 2, 'NO_HIRE', 'Not enough back-end experience for this role yet.'],
        ];
        foreach ($interviews as [$candidate, $who, $when, $type, $rating, $recommendation, $feedback]) {
            Interview::create([
                'candidate_id' => $candidates[$candidate]->id, 'interviewer_id' => $world->id($who), 'interviewer_name' => $world->name($who), 'scheduled_at' => $when,
                'type' => $type, 'location' => 'Video call', 'status' => $rating ? 'COMPLETED' : 'SCHEDULED', 'rating' => $rating, 'recommendation' => $recommendation, 'feedback' => $feedback,
            ]);
        }

        Offer::create([
            'candidate_id' => $candidates['Joseph']->id, 'status' => 'EXTENDED', 'base_salary_cents' => 15_600_00, 'currency' => 'USD',
            'start_date' => $world->workday($world->day(30)), 'expires_on' => $world->day(7), 'extended_at' => $world->at(-3), 'created_at' => $world->at(-4),
        ]);
    }
}
