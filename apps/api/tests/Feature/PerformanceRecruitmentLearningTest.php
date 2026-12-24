<?php

namespace Tests\Feature;

use App\Models\Notification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PerformanceRecruitmentLearningTest extends TestCase
{
    use RefreshDatabase;

    public function test_goals_checkins_and_a_review_cycle_end_to_end(): void
    {
        $tenant = $this->makeTenant();
        $hr = $this->makeMember($tenant, 'admin');
        $lead = $this->makeMember($tenant, 'member');
        $dev = $this->makeMember($tenant, 'member');
        $other = $this->makeMember($tenant, 'member');

        // Directory: lead manages dev; other has no manager.
        $this->actingInTenant($hr, $tenant);
        $leadEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Lead', 'userId' => $lead->id])->assertCreated()->json('data.id');
        $devEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Dev', 'userId' => $dev->id, 'managerId' => $leadEmp])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/hr/employees', ['name' => 'Other', 'userId' => $other->id])->assertCreated();

        // Manager sets a goal for a report; the report checks in.
        $this->actingInTenant($lead, $tenant);
        $goal = $this->postJson('/api/v1/performance/goals', ['title' => 'Ship billing', 'userId' => $dev->id, 'dueDate' => '2027-03-31'])
            ->assertCreated()->assertJsonPath('data.ownerName', $dev->name)->json('data.id');
        $this->postJson('/api/v1/performance/goals', ['title' => 'Nope', 'userId' => $other->id])->assertForbidden();
        $this->getJson('/api/v1/performance/goals?scope=team')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/performance/goals?scope=all')->assertForbidden();

        $this->actingInTenant($dev, $tenant);
        $this->postJson("/api/v1/performance/goals/{$goal}/checkins", ['progress' => 40, 'note' => 'API done'])->assertOk()
            ->assertJsonPath('data.progress', 40)->assertJsonPath('data.status', 'active')->assertJsonCount(1, 'data.checkins');
        $this->postJson("/api/v1/performance/goals/{$goal}/checkins", ['progress' => 100])->assertOk()->assertJsonPath('data.status', 'completed');
        $this->postJson("/api/v1/performance/goals/{$goal}/checkins", ['progress' => 50])->assertConflict();
        $this->assertSame(1, Notification::where('user_id', $dev->id)->where('category', 'performance')->count());

        // Someone outside the reporting line cannot see it.
        $this->actingInTenant($other, $tenant);
        $this->getJson("/api/v1/performance/goals/{$goal}")->assertNotFound();
        $this->getJson("/api/v1/performance/goals?userId={$dev->id}")->assertForbidden();
        $this->getJson('/api/v1/performance/cycles')->assertForbidden();

        // HR runs a cycle.
        $this->actingInTenant($hr, $tenant);
        $cycle = $this->postJson('/api/v1/performance/cycles', ['name' => 'H2 2026', 'periodStart' => '2026-07-01', 'periodEnd' => '2026-12-31', 'selfDue' => '2027-01-10'])
            ->assertCreated()->assertJsonPath('data.status', 'draft')->json('data.id');
        $this->postJson("/api/v1/performance/cycles/{$cycle}/open")->assertOk()->assertJsonPath('data.formCount', 4); // 3 self + 1 manager
        $this->postJson("/api/v1/performance/cycles/{$cycle}/open")->assertConflict();
        $this->postJson("/api/v1/performance/cycles/{$cycle}/peers", ['subjectId' => $dev->id, 'reviewerId' => $other->id])->assertOk();
        $this->postJson("/api/v1/performance/cycles/{$cycle}/peers", ['subjectId' => $dev->id, 'reviewerId' => $other->id])->assertConflict();
        $this->postJson("/api/v1/performance/cycles/{$cycle}/peers", ['subjectId' => $dev->id, 'reviewerId' => $dev->id])->assertUnprocessable();

        // Reviews get written.
        $this->actingInTenant($lead, $tenant);
        $forms = collect($this->getJson('/api/v1/performance/reviews/mine')->assertOk()->json('data'));
        $this->assertEqualsCanonicalizing(['self', 'manager'], $forms->pluck('type')->all());
        $managerForm = $forms->firstWhere('type', 'manager')['id'];
        $this->patchJson("/api/v1/performance/reviews/{$managerForm}", ['rating' => 4, 'strengths' => 'Ownership'])->assertOk()->assertJsonPath('data.status', 'pending');
        $this->postJson("/api/v1/performance/reviews/{$managerForm}/submit", ['rating' => 4])->assertUnprocessable()->assertJsonPath('errors.0.field', 'summary');
        $this->postJson("/api/v1/performance/reviews/{$managerForm}/submit", ['rating' => 4, 'summary' => 'Delivered billing ahead of time.'])->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->patchJson("/api/v1/performance/reviews/{$managerForm}", ['rating' => 5])->assertConflict();

        $this->actingInTenant($other, $tenant);
        $peerForm = collect($this->getJson('/api/v1/performance/reviews/mine')->json('data'))->firstWhere('type', 'peer')['id'];
        $this->postJson("/api/v1/performance/reviews/{$peerForm}/submit", ['rating' => 3, 'summary' => 'Helpful in code review.'])->assertOk();
        $this->getJson("/api/v1/performance/reviews/{$managerForm}")->assertNotFound();

        // Before close the subject sees nothing from others; after close they do, with peers anonymous.
        $this->actingInTenant($dev, $tenant);
        $this->getJson('/api/v1/performance/reviews/about-me')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/performance/reviews/{$managerForm}")->assertNotFound();

        $this->actingInTenant($hr, $tenant);
        $this->postJson("/api/v1/performance/cycles/{$cycle}/close")->assertOk()->assertJsonPath('data.status', 'closed');
        $this->getJson("/api/v1/hr/employees/{$devEmp}")->assertJsonPath('data.rating', 4);
        $this->getJson("/api/v1/hr/employees/{$devEmp}/reviews")->assertJsonCount(1, 'data');

        $this->actingInTenant($dev, $tenant);
        $about = collect($this->getJson('/api/v1/performance/reviews/about-me')->assertOk()->json('data'));
        $this->assertCount(2, $about);
        $this->assertNull($about->firstWhere('type', 'peer')['reviewerName']);
        $this->assertSame('Lead', $about->firstWhere('type', 'manager')['reviewerName']); // directory name
    }

    public function test_recruitment_from_opening_to_hire(): void
    {
        $tenant = $this->makeTenant();
        $recruiter = $this->makeMember($tenant, 'admin');
        $interviewer = $this->makeMember($tenant, 'member');
        $viewer = $this->makeMember($tenant, 'viewer');

        $this->actingInTenant($recruiter, $tenant);
        $req = $this->postJson('/api/v1/recruitment/requisitions', ['title' => 'Backend engineer', 'headcount' => 1, 'priority' => 'high', 'salaryMinCents' => 9000000, 'salaryMaxCents' => 8000000])
            ->assertUnprocessable()->json();
        $req = $this->postJson('/api/v1/recruitment/requisitions', ['title' => 'Backend engineer', 'headcount' => 1, 'priority' => 'high', 'salaryMinCents' => 8000000, 'salaryMaxCents' => 9000000, 'currency' => 'inr'])
            ->assertCreated()->assertJsonPath('data.status', 'open')->assertJsonPath('data.priority', 'high')->json('data.id');

        $cand = $this->postJson('/api/v1/recruitment/candidates', ['requisitionId' => $req, 'firstName' => 'Asha', 'lastName' => 'Rao', 'email' => 'Asha@Example.com', 'source' => 'Referral'])
            ->assertCreated()->assertJsonPath('data.email', 'asha@example.com')->json('data.id');
        $this->postJson('/api/v1/recruitment/candidates', ['requisitionId' => $req, 'firstName' => 'Dup', 'email' => 'asha@example.com'])->assertUnprocessable();
        $this->patchJson("/api/v1/recruitment/candidates/{$cand}", ['stage' => 'hired'])->assertUnprocessable();

        $this->postJson("/api/v1/recruitment/candidates/{$cand}/interviews", ['interviewerId' => $interviewer->id, 'scheduledAt' => '2020-01-01T10:00:00Z'])->assertUnprocessable();
        $interview = $this->postJson("/api/v1/recruitment/candidates/{$cand}/interviews", ['interviewerId' => $interviewer->id, 'scheduledAt' => now()->addDay()->toIso8601String(), 'type' => 'technical'])
            ->assertCreated()->json('data.id');
        $this->getJson("/api/v1/recruitment/candidates/{$cand}")->assertJsonPath('data.stage', 'interview');

        // Interviewer: sees only their interview, cannot open the candidate file.
        $this->actingInTenant($interviewer, $tenant);
        $this->getJson('/api/v1/recruitment/interviews/mine')->assertOk()->assertJsonPath('data.0.candidateName', 'Asha Rao')->assertJsonPath('data.0.requisitionTitle', 'Backend engineer');
        $this->getJson("/api/v1/recruitment/candidates/{$cand}")->assertForbidden();
        $this->patchJson("/api/v1/recruitment/interviews/{$interview}", ['status' => 'completed', 'rating' => 4])->assertUnprocessable();
        $this->patchJson("/api/v1/recruitment/interviews/{$interview}", ['status' => 'completed', 'rating' => 4, 'recommendation' => 'hire', 'feedback' => 'Strong systems design.'])
            ->assertOk()->assertJsonPath('data.recommendation', 'hire');
        $this->patchJson("/api/v1/recruitment/interviews/{$interview}", ['status' => 'cancelled'])->assertConflict();

        $this->actingInTenant($viewer, $tenant);
        $this->getJson('/api/v1/recruitment/interviews/mine')->assertForbidden();

        // Offer → accept → hire.
        $this->actingInTenant($recruiter, $tenant);
        $this->postJson("/api/v1/recruitment/candidates/{$cand}/hire")->assertConflict();
        $offer = $this->postJson("/api/v1/recruitment/candidates/{$cand}/offers", ['baseSalaryCents' => 8500000, 'startDate' => now()->addMonth()->toDateString()])
            ->assertCreated()->assertJsonPath('data.currency', 'INR')->assertJsonPath('data.status', 'draft')->json('data.id');
        $this->postJson("/api/v1/recruitment/candidates/{$cand}/offers", ['baseSalaryCents' => 1])->assertConflict();
        $this->postJson("/api/v1/recruitment/offers/{$offer}/accept")->assertConflict();
        $this->postJson("/api/v1/recruitment/offers/{$offer}/extend")->assertOk()->assertJsonPath('data.status', 'extended');
        $this->postJson("/api/v1/recruitment/offers/{$offer}/accept")->assertOk()->assertJsonPath('data.status', 'accepted');
        $employeeId = $this->postJson("/api/v1/recruitment/candidates/{$cand}/hire")->assertOk()->json('data.employeeId');

        $this->getJson("/api/v1/hr/employees/{$employeeId}")->assertOk()->assertJsonPath('data.name', 'Asha Rao')->assertJsonPath('data.title', 'Backend engineer');
        $this->getJson("/api/v1/recruitment/requisitions/{$req}")->assertJsonPath('data.status', 'closed')->assertJsonPath('data.pipeline.hired', 1);
        $this->postJson("/api/v1/recruitment/candidates/{$cand}/hire")->assertConflict();
        $this->deleteJson("/api/v1/recruitment/candidates/{$cand}")->assertConflict();
    }

    public function test_learning_plan_endorsements_and_role_gaps(): void
    {
        $tenant = $this->makeTenant();
        $hr = $this->makeMember($tenant, 'admin');
        $dev = $this->makeMember($tenant, 'member');
        $peer = $this->makeMember($tenant, 'member');

        $this->actingInTenant($hr, $tenant);
        $devEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Dev', 'userId' => $dev->id, 'skills' => [['name' => 'PHP', 'level' => 4], ['name' => 'SQL', 'level' => 2]]])
            ->assertCreated()->json('data.id');
        $role = $this->postJson('/api/v1/learning/roles', ['name' => 'Senior backend', 'requiredSkills' => [['name' => 'php', 'level' => 4], ['name' => 'SQL', 'level' => 4], ['name' => 'Docker', 'level' => 3]]])
            ->assertCreated()->json('data.id');
        $this->postJson('/api/v1/learning/roles', ['name' => 'Senior backend'])->assertUnprocessable();
        $gaps = $this->putJson("/api/v1/learning/employees/{$devEmp}/role", ['jobRoleId' => $role])->assertOk()->json('data');
        $this->assertSame(1, $gaps['met']);
        $this->assertSame(['skill' => 'Docker', 'required' => 3, 'current' => 0, 'gap' => 3], $gaps['skills'][0]);

        // HR adds to dev's plan; dev progresses and completes it.
        $item = $this->postJson('/api/v1/learning/items', ['userId' => $dev->id, 'title' => 'Docker deep dive', 'type' => 'course', 'skill' => 'Docker'])
            ->assertCreated()->assertJsonPath('data.assignedByName', $hr->name)->json('data.id');

        $this->actingInTenant($dev, $tenant);
        $this->postJson('/api/v1/learning/roles', ['name' => 'X'])->assertForbidden();
        $this->getJson('/api/v1/learning/items')->assertJsonCount(1, 'data');
        $this->patchJson("/api/v1/learning/items/{$item}", ['progress' => 30])->assertOk()->assertJsonPath('data.status', 'in_progress');
        $this->patchJson("/api/v1/learning/items/{$item}", ['status' => 'completed'])->assertOk()->assertJsonPath('data.progress', 100);
        $this->postJson("/api/v1/learning/employees/{$devEmp}/endorse", ['skill' => 'PHP'])->assertUnprocessable(); // self

        // A colleague cannot touch dev's plan, but can endorse once.
        $this->actingInTenant($peer, $tenant);
        $this->getJson("/api/v1/learning/items?userId={$dev->id}")->assertForbidden();
        $this->deleteJson("/api/v1/learning/items/{$item}")->assertNotFound();
        $this->postJson("/api/v1/learning/employees/{$devEmp}/endorse", ['skill' => 'Rust'])->assertUnprocessable();
        $skills = $this->postJson("/api/v1/learning/employees/{$devEmp}/endorse", ['skill' => 'php'])->assertOk()->json('data.skills');
        $this->assertSame(['PHP', 1, true], [$skills[0]['name'], $skills[0]['endorsements'], $skills[0]['endorsedByMe']]);
        $this->postJson("/api/v1/learning/employees/{$devEmp}/endorse", ['skill' => 'PHP'])->assertConflict();
        $this->postJson("/api/v1/learning/employees/{$devEmp}/unendorse", ['skill' => 'PHP'])->assertOk()->assertJsonPath('data.skills.0.endorsements', 0);
        $this->assertSame(1, Notification::where('user_id', $dev->id)->where('category', 'learning')->where('title', 'like', '%endorsed%')->count());
    }
}
