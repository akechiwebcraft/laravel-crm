<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ReportingSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_report_builder_validates_groups_and_trims_by_permission(): void
    {
        $tenant = $this->makeTenant();
        $other = $this->makeTenant('globex');
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $viewer = $this->makeMember($tenant, 'viewer');

        $this->actingInTenant($admin, $tenant);
        foreach ([['Acme', 'new', 500000, 'USD'], ['Globex', 'new', 250000, 'USD'], ['Initech', 'qualified', 100000, 'USD'], ['Umbrella', 'qualified', 70000, 'EUR']] as [$name, $status, $value, $cur]) {
            $this->postJson('/api/v1/crm/leads', ['name' => $name, 'status' => $status, 'valueCents' => $value, 'currency' => $cur, 'source' => 'web'])->assertCreated();
        }
        $this->actingInTenant($this->makeMember($other, 'admin'), $other);
        $this->postJson('/api/v1/crm/leads', ['name' => 'Other tenant', 'status' => 'new', 'valueCents' => 999, 'currency' => 'USD'])->assertCreated();

        $this->actingInTenant($admin, $tenant);
        $keys = collect($this->getJson('/api/v1/reports/datasets')->assertOk()->json('data'))->pluck('key');
        $this->assertTrue($keys->contains('timesheets'));

        // Money totals across currencies are refused.
        $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => ['groupBy' => ['status'], 'aggregates' => [['fn' => 'sum', 'column' => 'valueCents']]]])
            ->assertUnprocessable();
        // Unknown columns / injection attempts never reach SQL.
        $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => ['columns' => ['name; DROP TABLE leads']]])->assertUnprocessable();
        $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => ['columns' => ['name'], 'filters' => [['field' => 'valueCents', 'op' => 'gt', 'value' => 'abc']]]])->assertUnprocessable();

        $result = $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => [
            'groupBy' => ['status'], 'aggregates' => [['fn' => 'count'], ['fn' => 'sum', 'column' => 'valueCents']],
            'filters' => [['field' => 'currency', 'op' => 'eq', 'value' => 'usd']], 'sort' => ['field' => 'sum_valueCents', 'dir' => 'desc'], 'chart' => 'bar',
        ]])->assertOk()->json('data');
        $this->assertSame([['status' => 'new', 'count_all' => 2, 'sum_valueCents' => 750000], ['status' => 'qualified', 'count_all' => 1, 'sum_valueCents' => 100000]], $result['rows']);
        $this->assertSame('money', $result['columns'][2]['type']);

        $plain = $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => ['columns' => ['name', 'valueCents'], 'filters' => [['field' => 'name', 'op' => 'contains', 'value' => 'GLO']]]])->json('data');
        $this->assertSame([['name' => 'Globex', 'valueCents' => 250000]], $plain['rows']);

        $report = $this->postJson('/api/v1/reports', ['name' => 'Pipeline by status', 'dataset' => 'leads', 'visibility' => 'tenant', 'definition' => [
            'groupBy' => ['currency'], 'aggregates' => [['fn' => 'sum', 'column' => 'valueCents']], 'chart' => 'bar',
        ]])->assertCreated()->json('data');
        $this->postJson('/api/v1/reports', ['name' => 'Hours', 'dataset' => 'timesheets', 'definition' => ['aggregates' => [['fn' => 'sum', 'column' => 'totalHours']], 'chart' => 'stat']])->assertCreated();
        $this->postJson("/api/v1/reports/{$report['id']}/run")->assertOk()->assertJsonPath('data.rows', [['currency' => 'EUR', 'sum_valueCents' => 70000], ['currency' => 'USD', 'sum_valueCents' => 850000]]);
        $csv = $this->get("/api/v1/reports/{$report['id']}/export")->assertOk()->getContent();
        $this->assertStringContainsString('"Currency","Sum of Value (cents)"', $csv);

        // Members see the shared report, not the admin's personal one; they cannot edit it.
        $this->actingInTenant($member, $tenant);
        $this->assertSame(['Pipeline by status'], collect($this->getJson('/api/v1/reports')->json('data'))->pluck('name')->all());
        $this->patchJson("/api/v1/reports/{$report['id']}", ['name' => 'Mine now'])->assertForbidden();
        $this->postJson("/api/v1/reports/{$report['id']}/pin")->assertOk()->assertJsonPath('data.pinned', true);
        $this->assertSame(850000, $this->getJson('/api/v1/reports/dashboard')->json('data.0.result.rows.1.sum_valueCents'));
        // Members lack timesheet.approve: the dataset is hidden and refused.
        $this->assertFalse(collect($this->getJson('/api/v1/reports/datasets')->json('data'))->pluck('key')->contains('timesheets'));
        $this->postJson('/api/v1/reports/preview', ['dataset' => 'timesheets', 'definition' => ['columns' => ['ownerName']]])->assertForbidden();

        // Viewers can run and pin but not build.
        $this->actingInTenant($viewer, $tenant);
        $this->postJson("/api/v1/reports/{$report['id']}/run")->assertOk();
        $this->postJson('/api/v1/reports/preview', ['dataset' => 'leads', 'definition' => ['columns' => ['name']]])->assertForbidden();

        // Made private again: it leaves the member's dashboard.
        $this->actingInTenant($admin, $tenant);
        $this->patchJson("/api/v1/reports/{$report['id']}", ['visibility' => 'personal'])->assertOk();
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/reports/dashboard')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/reports/{$report['id']}/run")->assertNotFound();
    }

    public function test_global_search_is_trimmed_by_permission_and_row_rules(): void
    {
        $tenant = $this->makeTenant();
        $other = $this->makeTenant('globex');
        $agent = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $viewer = $this->makeMember($tenant, 'viewer');

        $this->actingInTenant($agent, $tenant);
        $this->postJson('/api/v1/crm/leads', ['name' => 'Zephyr Labs', 'status' => 'new'])->assertCreated();
        $this->postJson('/api/v1/projects', ['name' => 'Zephyr rollout', 'status' => 'active'])->assertCreated();
        $this->postJson('/api/v1/help/tickets', ['subject' => 'Zephyr login broken', 'body' => 'Cannot sign in at all today.'])->assertCreated();
        $this->postJson('/api/v1/kb/articles', ['title' => 'Zephyr draft guide', 'body' => 'Draft body text here.', 'status' => 'draft'])->assertCreated();
        $this->actingInTenant($this->makeMember($other, 'admin'), $other);
        $this->postJson('/api/v1/crm/leads', ['name' => 'Zephyr Elsewhere', 'status' => 'new'])->assertCreated();

        $this->actingInTenant($agent, $tenant);
        $res = $this->getJson('/api/v1/search?q=zephyr')->assertOk()->json('data');
        $this->assertSame(4, $res['total']);
        $this->assertEqualsCanonicalizing(['lead', 'project', 'ticket', 'article'], array_column($res['groups'], 'type'));
        $this->assertSame('/crm/leads?search=Zephyr%20Labs', $res['groups'][array_search('lead', array_column($res['groups'], 'type'))]['hits'][0]['url']);
        $this->getJson('/api/v1/search?q=zephyr&type=lead')->assertJsonPath('data.total', 1);
        $this->getJson('/api/v1/search?q=z')->assertUnprocessable();
        $this->getJson('/api/v1/search?q=100%25')->assertJsonPath('data.total', 0); // % is literal, not a wildcard

        // A member sees neither someone else's ticket nor a draft article.
        $this->actingInTenant($member, $tenant);
        $types = array_column($this->getJson('/api/v1/search?q=zephyr')->json('data.groups'), 'type');
        $this->assertEqualsCanonicalizing(['lead', 'project'], $types);

        // Asking for a type you cannot read is empty, not a 403.
        $this->actingInTenant($viewer, $tenant);
        $this->getJson('/api/v1/search?q=zephyr&type=invoice')->assertOk()->assertJsonPath('data.total', 0);

        $this->actingInTenant($agent, $tenant);
        $this->getJson('/api/v1/search?q=Zephyr');
        // Latest first, case-insensitively distinct.
        $this->getJson('/api/v1/search/recent')->assertJsonPath('data', ['Zephyr', '100%']);
        $this->deleteJson('/api/v1/search/recent')->assertOk();
        $this->getJson('/api/v1/search/recent')->assertJsonCount(0, 'data');
    }
}
