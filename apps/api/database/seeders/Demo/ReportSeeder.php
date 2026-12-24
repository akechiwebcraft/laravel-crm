<?php

namespace Database\Seeders\Demo;

use App\Models\ReportDefinition;
use App\Models\ReportPin;
use App\Support\ReportQuery;
use Illuminate\Database\Seeder;

/** Saved reports, two of them pinned to the owner's dashboard. */
class ReportSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        $count = [['fn' => 'count', 'column' => null]];
        $reports = [
            ['Deals by stage', 'How many deals are in each stage.', 'deals', ['groupBy' => ['stage'], 'aggregates' => $count, 'chart' => 'bar'], 'TENANT', true],
            ['Open tasks by person', null, 'tasks', ['groupBy' => ['assigneeName'], 'aggregates' => $count, 'filters' => [['field' => 'status', 'op' => 'ne', 'value' => 'done']], 'chart' => 'bar'], 'TENANT', true],
            ['Invoiced per month (USD)', null, 'invoices', ['groupBy' => ['issueMonth'], 'aggregates' => [['fn' => 'sum', 'column' => 'totalCents']], 'filters' => [['field' => 'currency', 'op' => 'eq', 'value' => 'USD'], ['field' => 'issueDate', 'op' => 'not_null']], 'chart' => 'bar'], 'TENANT', false],
            ['Hot leads', 'Leads with a score above 60.', 'leads', ['columns' => ['name', 'company', 'score', 'ownerName'], 'filters' => [['field' => 'score', 'op' => 'gt', 'value' => 60]], 'sort' => ['field' => 'score', 'dir' => 'desc']], 'PERSONAL', false],
        ];
        $owner = $world->users['owner'];
        foreach ($reports as $i => [$name, $description, $dataset, $definition, $visibility, $pinned]) {
            $report = ReportDefinition::create([
                'name' => $name, 'description' => $description, 'dataset' => $dataset, 'definition' => ReportQuery::validate(ReportQuery::dataset($dataset), $definition),
                'visibility' => $visibility, 'owner_id' => $owner->id, 'owner_name' => $owner->name,
            ]);
            if ($pinned) {
                ReportPin::create(['user_id' => $owner->id, 'report_id' => $report->id, 'sort_order' => $i]);
            }
        }
    }
}
