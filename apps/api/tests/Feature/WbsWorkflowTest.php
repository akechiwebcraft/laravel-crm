<?php

namespace Tests\Feature;

use App\Support\WorkflowEngine;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WbsWorkflowTest extends TestCase
{
    use RefreshDatabase;

    public function test_wbs_plan_editing_dependencies_and_approval(): void
    {
        $tenant = $this->makeTenant();
        $planner = $this->makeMember($tenant, 'member');
        $approver = $this->makeMember($tenant, 'admin');
        $viewer = $this->makeMember($tenant, 'viewer');

        $this->actingInTenant($planner, $tenant);
        $plan = $this->postJson('/api/v1/wbs/plans', ['name' => 'Website rebuild', 'currency' => 'inr', 'version' => 'v1'])
            ->assertCreated()->assertJsonPath('data.status', 'draft')->assertJsonPath('data.currency', 'INR')->json('data.id');
        $this->postJson("/api/v1/wbs/plans/{$plan}/submit")->assertUnprocessable(); // no tasks

        $m = $this->postJson("/api/v1/wbs/plans/{$plan}/milestones", ['name' => 'Design done', 'dueDate' => '2027-01-31'])->assertOk()->json('data.milestones.0.id');
        $design = $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'Design', 'wbsCode' => '1.1', 'milestoneId' => $m, 'minutes' => 600, 'costCents' => 500000])->assertOk()->json('data.tasks.0.id');
        $build = $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'Build', 'wbsCode' => '1.2', 'minutes' => 1200, 'costCents' => 900000, 'ownerId' => $planner->id])->assertOk()->json('data.tasks.1.id');
        $test = $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'Test', 'minutes' => 300, 'startDate' => '2027-02-10', 'endDate' => '2027-02-01'])->assertUnprocessable();
        $test = $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'Test', 'minutes' => 300])->assertOk()->json('data.tasks.2.id');

        $this->postJson("/api/v1/wbs/plans/{$plan}/dependencies", ['fromTaskId' => $design, 'toTaskId' => $build])->assertOk();
        $this->postJson("/api/v1/wbs/plans/{$plan}/dependencies", ['fromTaskId' => $build, 'toTaskId' => $test])->assertOk();
        $this->postJson("/api/v1/wbs/plans/{$plan}/dependencies", ['fromTaskId' => $test, 'toTaskId' => $design])->assertUnprocessable()->assertJsonPath('errors.0.field', 'toTaskId'); // cycle
        $this->postJson("/api/v1/wbs/plans/{$plan}/dependencies", ['fromTaskId' => $design, 'toTaskId' => $design])->assertUnprocessable();
        $this->postJson("/api/v1/wbs/plans/{$plan}/dependencies", ['fromTaskId' => $design, 'toTaskId' => $build])->assertConflict();
        $this->patchJson("/api/v1/wbs/plans/{$plan}/tasks/{$design}", ['parentId' => $design])->assertUnprocessable();

        $detail = $this->patchJson("/api/v1/wbs/plans/{$plan}/tasks/{$design}", ['status' => 'done'])->assertOk()->json('data');
        $this->assertSame(2100, $detail['totalMinutes']);
        $this->assertSame(1400000, $detail['totalCostCents']);
        $this->assertSame(100, $detail['milestones'][0]['progress']);
        $this->assertSame($design, collect($detail['tasks'])->firstWhere('id', $build)['dependsOn'][0]['taskId']);

        $this->actingInTenant($viewer, $tenant);
        $this->getJson("/api/v1/wbs/plans/{$plan}")->assertOk();
        $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'x'])->assertForbidden();

        $this->actingInTenant($planner, $tenant);
        $this->postJson("/api/v1/wbs/plans/{$plan}/submit")->assertOk()->assertJsonPath('data.status', 'in_review');
        $this->postJson("/api/v1/wbs/plans/{$plan}/tasks", ['name' => 'Late'])->assertConflict(); // locked
        $this->postJson("/api/v1/wbs/plans/{$plan}/approve")->assertForbidden(); // members cannot approve

        $this->actingInTenant($approver, $tenant);
        $inbox = $this->getJson('/api/v1/approvals/inbox')->assertOk()->json('data');
        $this->assertSame(1, $inbox['counts']['wbs']);
        $this->postJson("/api/v1/wbs/plans/{$plan}/reject")->assertUnprocessable()->assertJsonPath('errors.0.field', 'note');
        $this->postJson("/api/v1/wbs/plans/{$plan}/reject", ['note' => 'Add QA estimate'])->assertOk()->assertJsonPath('data.status', 'rejected');

        $this->actingInTenant($planner, $tenant);
        $this->patchJson("/api/v1/wbs/plans/{$plan}/tasks/{$test}", ['minutes' => 480])->assertOk();
        $this->postJson("/api/v1/wbs/plans/{$plan}/submit")->assertOk();

        $this->actingInTenant($approver, $tenant);
        $approved = $this->postJson("/api/v1/wbs/plans/{$plan}/approve")->assertOk()->assertJsonPath('data.status', 'approved')->json('data');
        $this->assertSame(['Approved v1', 2280, 1400000, 3], [$approved['baselines'][0]['label'], $approved['baselines'][0]['totalMinutes'], $approved['baselines'][0]['totalCostCents'], $approved['baselines'][0]['taskCount']]);
        $this->postJson("/api/v1/wbs/plans/{$plan}/reopen")->assertOk()->assertJsonPath('data.status', 'draft')->assertJsonCount(1, 'data.baselines');
        $this->getJson('/api/v1/approvals/inbox')->assertJsonPath('data.total', 0);
    }

    public function test_approval_tally_rules(): void
    {
        $this->assertSame('PENDING', WorkflowEngine::tally('ANY', ['a', 'b'], []));
        $this->assertSame('APPROVED', WorkflowEngine::tally('ANY', ['a', 'b'], [['b', 'APPROVE']]));
        $this->assertSame('PENDING', WorkflowEngine::tally('ALL', ['a', 'b'], [['b', 'APPROVE']]));
        $this->assertSame('APPROVED', WorkflowEngine::tally('ALL', ['a', 'b'], [['b', 'APPROVE'], ['a', 'APPROVE']]));
        $this->assertSame('REJECTED', WorkflowEngine::tally('ALL', ['a', 'b'], [['b', 'APPROVE'], ['a', 'REJECT']]));
        $this->assertSame('PENDING', WorkflowEngine::tally('ANY', ['a'], [['stranger', 'APPROVE']]));
        $this->assertTrue(WorkflowEngine::evaluate(['predicates' => [['field' => 'amount', 'op' => 'gt', 'value' => 1000]]], ['amount' => 1500]));
        $this->assertFalse(WorkflowEngine::evaluate(['predicates' => [['field' => 'amount', 'op' => 'gt', 'value' => 1000], ['field' => 'dept', 'op' => 'eq', 'value' => 'it']]], ['amount' => 1500, 'dept' => 'ops']));
        $this->assertTrue(WorkflowEngine::evaluate(['match' => 'any', 'predicates' => [['field' => 'amount', 'op' => 'gt', 'value' => 1000], ['field' => 'dept', 'op' => 'eq', 'value' => 'it']]], ['amount' => 1500, 'dept' => 'ops']));
    }

    public function test_a_two_step_workflow_with_a_condition_runs_end_to_end(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'owner');
        $lead = $this->makeMember($tenant, 'member');
        $finance1 = $this->makeMember($tenant, 'admin');
        $finance2 = $this->makeMember($tenant, 'admin');
        $staff = $this->makeMember($tenant, 'member');
        $outsider = $this->makeMember($tenant, 'member');

        $this->actingInTenant($owner, $tenant);
        $leadEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Lead', 'userId' => $lead->id])->json('data.id');
        $this->postJson('/api/v1/hr/employees', ['name' => 'Staff', 'userId' => $staff->id, 'managerId' => $leadEmp])->assertCreated();

        $steps = [
            ['type' => 'approval', 'name' => 'Manager approval', 'config' => ['approvers' => ['strategy' => 'manager-of-requester']]],
            ['type' => 'condition', 'name' => 'Over 1,000?', 'config' => ['predicates' => [['field' => 'amount', 'op' => 'gt', 'value' => 1000]], 'onFalse' => 'stop']],
            ['type' => 'approval', 'name' => 'Finance', 'config' => ['approvers' => ['strategy' => 'role', 'roleSlug' => 'admin'], 'mode' => 'ALL']],
            ['type' => 'notify', 'name' => 'Tell requester', 'config' => ['recipients' => ['requester'], 'message' => 'Purchase {{title}} approved for {{payload.amount}}']],
        ];
        $this->postJson('/api/v1/workflows/definitions', ['key' => 'purchase', 'name' => 'Purchase', 'steps' => [['type' => 'notify', 'name' => 'x', 'config' => ['recipients' => ['requester']]]]])
            ->assertUnprocessable(); // no approval step
        $def = $this->postJson('/api/v1/workflows/definitions', [
            'key' => 'purchase', 'name' => 'Purchase request', 'isActive' => true, 'steps' => $steps,
            'fields' => [['key' => 'amount', 'label' => 'Amount', 'type' => 'number', 'required' => true], ['key' => 'vendor', 'label' => 'Vendor', 'type' => 'text']],
        ])->assertCreated()->assertJsonPath('data.version', 1)->json('data');

        // Small purchase: manager approves, the condition stops it there.
        $this->actingInTenant($staff, $tenant);
        $this->postJson('/api/v1/workflows/requests', ['definitionId' => $def['id'], 'title' => 'Mouse', 'payload' => []])->assertUnprocessable()->assertJsonPath('errors.0.field', 'payload.amount');
        $small = $this->postJson('/api/v1/workflows/requests', ['definitionId' => $def['id'], 'title' => 'Mouse', 'payload' => ['amount' => '40', 'ignored' => 'x']])
            ->assertCreated()->assertJsonPath('data.status', 'waiting')->assertJsonPath('data.payload', ['amount' => 40])->json('data');

        $this->actingInTenant($outsider, $tenant);
        $this->getJson("/api/v1/workflows/requests/{$small['id']}")->assertNotFound();
        $this->postJson("/api/v1/workflows/approvals/{$small['approvals'][0]['id']}/decide", ['decision' => 'approve'])->assertNotFound();

        $this->actingInTenant($lead, $tenant);
        $this->assertSame(1, $this->getJson('/api/v1/approvals/inbox')->json('data.counts.workflow'));
        $this->postJson("/api/v1/workflows/approvals/{$small['approvals'][0]['id']}/decide", ['decision' => 'approve'])->assertOk()
            ->assertJsonPath('data.status', 'completed')->assertJsonPath('data.steps.2.state', 'skipped');

        // Big purchase: manager, then BOTH finance admins (owner is not admin-role, requester excluded).
        $this->actingInTenant($staff, $tenant);
        $big = $this->postJson('/api/v1/workflows/requests', ['definitionId' => $def['id'], 'title' => 'Laptops', 'payload' => ['amount' => 250000]])->json('data');

        // Editing the definition does not touch the running request.
        $this->actingInTenant($owner, $tenant);
        $this->patchJson("/api/v1/workflows/definitions/{$def['id']}", ['steps' => [$steps[0]], 'expectedUpdatedAt' => $def['updatedAt']])->assertOk()->assertJsonPath('data.version', 2);

        $this->actingInTenant($lead, $tenant);
        $after = $this->postJson("/api/v1/workflows/approvals/{$big['approvals'][0]['id']}/decide", ['decision' => 'approve', 'comment' => 'ok'])->assertOk()->json('data');
        $this->assertSame('waiting', $after['status']);
        $this->assertSame(2, $after['currentStep']);
        $finance = $after['approvals'][1];
        $this->assertSame(2, $finance['approverCount']);

        $this->actingInTenant($finance1, $tenant);
        $this->postJson("/api/v1/workflows/approvals/{$finance['id']}/decide", ['decision' => 'approve'])->assertOk()->assertJsonPath('data.status', 'waiting');
        $this->postJson("/api/v1/workflows/approvals/{$finance['id']}/decide", ['decision' => 'approve'])->assertConflict();
        $this->actingInTenant($finance2, $tenant);
        $this->postJson("/api/v1/workflows/approvals/{$finance['id']}/decide", ['decision' => 'reject'])->assertUnprocessable();
        $done = $this->postJson("/api/v1/workflows/approvals/{$finance['id']}/decide", ['decision' => 'approve'])->assertOk()->json('data');
        $this->assertSame('completed', $done['status']);
        $this->assertSame(['started', 'approval', 'decision', 'condition', 'approval', 'decision', 'decision', 'notify', 'completed'], array_column($done['events'], 'kind'));

        $this->actingInTenant($staff, $tenant);
        $titles = collect($this->getJson('/api/v1/notifications')->json('data'))->pluck('title');
        $this->assertTrue($titles->contains('Purchase Laptops approved for 250000'));
        $this->getJson('/api/v1/workflows/requests')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/workflows/requests?scope=all')->assertNotFound();

        // A third request is cancelled by its requester.
        $third = $this->postJson('/api/v1/workflows/requests', ['definitionId' => $def['id'], 'title' => 'Chair', 'payload' => ['amount' => 90]])->json('data.id');
        $this->postJson("/api/v1/workflows/requests/{$third}/cancel", ['reason' => 'Not needed'])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->actingInTenant($lead, $tenant);
        $this->getJson('/api/v1/approvals/inbox')->assertJsonPath('data.total', 0);
        $this->actingInTenant($owner, $tenant);
        $this->deleteJson("/api/v1/workflows/definitions/{$def['id']}")->assertConflict();
    }
}
