<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LeaveAttendanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-16 10:00:00'); // a Wednesday
    }

    /** @return array{0: mixed, 1: mixed, 2: mixed, 3: string} tenant, member, admin, casual leave type id */
    private function setUpLeave(): array
    {
        $tenant = $this->makeTenant();
        $member = $this->makeMember($tenant, 'member');
        $admin = $this->makeMember($tenant, 'admin');
        $this->actingInTenant($admin, $tenant);
        $casual = $this->postJson('/api/v1/leave/types', ['name' => 'Casual leave', 'code' => 'cl', 'yearlyAllowance' => '12', 'color' => '#0ea5e9'])
            ->assertCreated()->assertJsonPath('data.code', 'CL')->assertJsonPath('data.yearlyAllowance', 12)->json('data.id');
        $this->postJson('/api/v1/leave/holidays', ['name' => 'Christmas', 'date' => '2026-12-25'])->assertCreated();
        $this->postJson('/api/v1/leave/holidays', ['name' => 'Again', 'date' => '2026-12-25'])->assertStatus(422);
        $this->postJson('/api/v1/leave/balances/allocate', ['year' => 2026])->assertOk()->assertJsonPath('data.created', 2);
        $this->postJson('/api/v1/leave/balances/allocate', ['year' => 2026])->assertJsonPath('data.created', 0);

        return [$tenant, $member, $admin, $casual];
    }

    public function test_days_are_counted_by_the_server_and_the_balance_moves_with_the_decision(): void
    {
        [$tenant, $member, $admin, $casual] = $this->setUpLeave();
        $this->actingInTenant($member, $tenant);

        // Mon 21 .. Fri 25 Dec: Christmas is a holiday, so 4 days, whatever the client thinks.
        $this->postJson('/api/v1/leave/requests/quote', ['leaveTypeId' => $casual, 'startDate' => '2026-12-21', 'endDate' => '2026-12-25'])
            ->assertOk()->assertJsonPath('data.days', 4)->assertJsonPath('data.availableAfter', 8);
        $id = $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-21', 'endDate' => '2026-12-27', 'days' => 1, 'reason' => 'Family trip'])
            ->assertCreated()->assertJsonPath('data.days', 4)->assertJsonPath('data.status', 'pending')->json('data.id');

        $this->getJson('/api/v1/leave/balances')->assertOk()
            ->assertJsonPath('data.0.pending', 4)->assertJsonPath('data.0.available', 8);

        // Overlap, weekend-only, half day over two dates, crossing the year and overdraw are refused.
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-24', 'endDate' => '2026-12-24'])->assertStatus(422)->assertJsonPath('errors.0.field', 'startDate');
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-19', 'endDate' => '2026-12-20'])->assertStatus(422);
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-17', 'endDate' => '2026-12-18', 'halfDay' => true])->assertStatus(422)->assertJsonPath('errors.0.field', 'halfDay');
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-30', 'endDate' => '2027-01-04'])->assertStatus(422);
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-11-17', 'endDate' => '2026-12-04'])->assertStatus(422)->assertJsonPath('errors.0.field', 'endDate');

        // A half day counts 0.5.
        $half = $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-18', 'endDate' => '2026-12-18', 'halfDay' => true])
            ->assertCreated()->assertJsonPath('data.days', 0.5)->json('data.id');

        // The member cannot approve; nobody approves their own.
        $this->postJson("/api/v1/leave/requests/{$id}/approve")->assertForbidden();
        $this->actingInTenant($admin, $tenant);
        $this->getJson('/api/v1/leave/requests/pending')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson("/api/v1/leave/requests/{$id}/approve", ['note' => 'Enjoy'])->assertOk()->assertJsonPath('data.status', 'approved');
        $this->postJson("/api/v1/leave/requests/{$id}/approve")->assertStatus(409);
        $this->postJson("/api/v1/leave/requests/{$half}/reject")->assertStatus(422); // a reason is required
        $this->postJson("/api/v1/leave/requests/{$half}/reject", ['note' => 'Release day'])->assertOk();

        $this->getJson("/api/v1/leave/balances?userId={$member->id}")
            ->assertJsonPath('data.0.used', 4)->assertJsonPath('data.0.pending', 0)->assertJsonPath('data.0.available', 8);
        $this->getJson('/api/v1/leave/calendar?from=2026-12-01&to=2026-12-31')
            ->assertJsonCount(1, 'data.absences')->assertJsonPath('data.absences.0.ownerName', $member->name)
            ->assertJsonMissingPath('data.absences.0.reason');

        // The owner cancels upcoming approved leave and gets the days back; others cannot.
        $this->postJson("/api/v1/leave/requests/{$id}/cancel")->assertForbidden();
        $this->actingInTenant($member, $tenant);
        $this->getJson("/api/v1/leave/balances?userId={$admin->id}")->assertForbidden();
        $this->postJson("/api/v1/leave/requests/{$id}/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->getJson('/api/v1/leave/balances')->assertJsonPath('data.0.used', 0)->assertJsonPath('data.0.available', 12);
        $this->getJson('/api/v1/leave/requests')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/leave/requests?scope=all')->assertForbidden();

        $this->assertDatabaseHas('audit_logs', ['entity' => 'leave.request', 'action' => 'APPROVE', 'user_id' => $admin->id]);
    }

    public function test_untracked_types_auto_approval_and_missing_allocation(): void
    {
        [$tenant, $member, $admin] = $this->setUpLeave();
        $wfh = $this->postJson('/api/v1/leave/types', ['name' => 'Work from home', 'code' => 'WFH', 'tracksBalance' => false, 'requiresApproval' => false, 'isPaid' => true])->json('data.id');
        $sick = $this->postJson('/api/v1/leave/types', ['name' => 'Sick', 'code' => 'SL'])->json('data.id');
        $this->postJson('/api/v1/leave/types', ['name' => 'Dup', 'code' => 'sl'])->assertStatus(422);

        $this->actingInTenant($member, $tenant);
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $wfh, 'startDate' => '2026-12-17', 'endDate' => '2026-12-17'])
            ->assertCreated()->assertJsonPath('data.status', 'approved');
        // Tracked, but HR never allocated it for this person.
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $sick, 'startDate' => '2026-12-18', 'endDate' => '2026-12-18'])
            ->assertStatus(422)->assertJsonPath('errors.0.field', 'leaveTypeId');

        $this->actingInTenant($admin, $tenant);
        $this->putJson('/api/v1/leave/balances', ['userId' => $member->id, 'leaveTypeId' => $sick, 'year' => 2026, 'allocated' => '1.5'])
            ->assertOk()->assertJsonPath('data.available', 1.5);
        $balance = $this->putJson('/api/v1/leave/balances', ['userId' => $member->id, 'leaveTypeId' => $sick, 'year' => 2026, 'allocated' => '1.25'])->assertStatus(422);
        $rows = array_column($this->getJson("/api/v1/leave/balances?userId={$member->id}")->json('data'), null, 'code');
        $this->assertNull($rows['WFH']['available']); // untracked: no balance at all
        $id = $rows['SL']['id'];
        $this->postJson("/api/v1/leave/balances/{$id}/adjust", ['days' => '-0.5', 'reason' => 'Correction'])->assertOk()->assertJsonPath('data.available', 1);

        // A used type cannot be deleted, only deactivated.
        $this->deleteJson("/api/v1/leave/types/{$wfh}")->assertStatus(409);
        $this->deleteJson("/api/v1/leave/types/{$sick}")->assertOk();
    }

    public function test_check_in_out_month_view_and_corrections(): void
    {
        [$tenant, $member, $admin, $casual] = $this->setUpLeave();
        $this->actingInTenant($member, $tenant);

        $this->postJson('/api/v1/attendance/check-out', ['date' => '2026-12-16'])->assertStatus(409);
        $this->postJson('/api/v1/attendance/check-in', ['date' => '2026-12-10'])->assertStatus(422); // not today
        // The employee's local day may be a day ahead of UTC.
        $this->postJson('/api/v1/attendance/check-in', ['date' => '2026-12-16'])->assertCreated();
        $this->postJson('/api/v1/attendance/check-in', ['date' => '2026-12-16'])->assertStatus(409);
        $this->travel(8 * 60 + 30)->minutes();
        $this->postJson('/api/v1/attendance/check-out', ['date' => '2026-12-16'])->assertOk()->assertJsonPath('data.workMinutes', 510);
        $this->postJson('/api/v1/attendance/check-out', ['date' => '2026-12-16'])->assertStatus(409);

        // Forgot Monday entirely: ask for a correction.
        $reg = $this->postJson('/api/v1/attendance/regularizations', [
            'date' => '2026-12-14', 'checkIn' => '2026-12-14T03:30:00Z', 'checkOut' => '2026-12-14T12:00:00Z', 'reason' => 'Forgot to check in',
        ])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/attendance/regularizations', [
            'date' => '2026-12-14', 'checkIn' => '2026-12-14T04:00:00Z', 'checkOut' => '2026-12-14T12:00:00Z', 'reason' => 'Again',
        ])->assertStatus(409);
        $this->postJson('/api/v1/attendance/regularizations', [
            'date' => '2026-12-15', 'checkIn' => '2026-12-15T12:00:00Z', 'checkOut' => '2026-12-15T10:00:00Z', 'reason' => 'Backwards',
        ])->assertStatus(422);
        $this->postJson("/api/v1/attendance/regularizations/{$reg}/approve")->assertForbidden();

        $this->actingInTenant($admin, $tenant);
        $this->getJson('/api/v1/attendance/regularizations/pending')->assertJsonCount(1, 'data');
        $this->postJson("/api/v1/attendance/regularizations/{$reg}/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->getJson('/api/v1/attendance/team?date=2026-12-16')->assertOk()
            ->assertJsonFragment(['name' => $member->name, 'state' => 'checked_out']);

        $this->actingInTenant($member, $tenant);
        $this->postJson('/api/v1/leave/requests', ['leaveTypeId' => $casual, 'startDate' => '2026-12-21', 'endDate' => '2026-12-21'])->assertCreated();
        $month = $this->getJson('/api/v1/attendance/month?month=2026-12&today=2026-12-16')->assertOk()->json('data');
        $byDate = array_column($month['days'], null, 'date');
        $this->assertSame('present', $byDate['2026-12-14']['status']);
        $this->assertTrue($byDate['2026-12-14']['regularized']);
        $this->assertSame(510, $byDate['2026-12-14']['workMinutes']);
        $this->assertSame('absent', $byDate['2026-12-15']['status']);
        $this->assertSame('weekend', $byDate['2026-12-13']['status']);
        $this->assertSame('holiday', $byDate['2026-12-25']['status']);
        $this->assertSame('upcoming', $byDate['2026-12-21']['status']); // pending leave is not leave yet
        $this->assertSame(2, $month['totals']['present']);
        $this->assertSame(1020, $month['totals']['workMinutes']);

        $this->getJson('/api/v1/attendance/team')->assertForbidden();
        $this->getJson("/api/v1/attendance/month?userId={$admin->id}")->assertForbidden();
    }
}
