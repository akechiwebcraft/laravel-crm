<?php

namespace Database\Seeders\Demo;

use App\Models\WorkflowApproval;
use App\Models\WorkflowDefinition;
use App\Models\WorkflowInstance;
use App\Models\WorkflowInstanceEvent;
use App\Support\WorkflowEngine;
use Illuminate\Database\Seeder;

/** Two approval workflows, with requests that are waiting, approved and rejected. */
class WorkflowSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        $purchase = $this->define($world, 'purchase-request', 'Purchase request', 'Anything over 500 USD needs an approval.', true, [
            ['type' => 'condition', 'name' => 'Over 500 USD', 'config' => ['match' => 'all', 'onFalse' => 'stop', 'predicates' => [['field' => 'amount', 'op' => 'gt', 'value' => 500]]]],
            ['type' => 'approval', 'name' => 'Owner approval', 'config' => ['approvers' => ['strategy' => 'tenant-owner'], 'mode' => 'ANY', 'onReject' => 'stop']],
            ['type' => 'notify', 'name' => 'Tell the requester', 'config' => ['recipients' => ['requester'], 'message' => '{{title}} was approved']],
        ], [
            ['key' => 'item', 'label' => 'What do you need?', 'type' => 'text', 'required' => true],
            ['key' => 'amount', 'label' => 'Amount (USD)', 'type' => 'number', 'required' => true],
            ['key' => 'reason', 'label' => 'Why?', 'type' => 'textarea', 'required' => false],
        ]);
        $this->define($world, 'travel-request', 'Travel request', 'Not switched on yet.', false, [
            ['type' => 'approval', 'name' => 'Manager approval', 'config' => ['approvers' => ['strategy' => 'manager-of-requester'], 'mode' => 'ANY', 'onReject' => 'stop']],
        ], [['key' => 'destination', 'label' => 'Where to?', 'type' => 'text', 'required' => true]]);

        // who, title, payload, decision (null = still waiting for the owner), comment
        $requests = [
            ['rohan', 'Second monitor and dock', ['item' => 'Monitor and docking station', 'amount' => 780, 'reason' => 'Faster reviews'], null, null],
            ['sara', 'Design tool licences', ['item' => 'Two yearly licences', 'amount' => 1200, 'reason' => 'Current ones run out'], 'APPROVE', 'Yes, please renew.'],
            ['arjun', 'Trade fair stand', ['item' => 'Stand and banners', 'amount' => 9500, 'reason' => 'Meet retail customers'], 'REJECT', 'Not this year.'],
            ['vikram', 'Headsets', ['item' => 'Three headsets', 'amount' => 240, 'reason' => 'Clearer calls'], null, null],
        ];
        foreach ($requests as [$who, $title, $payload, $decision, $comment]) {
            $instance = WorkflowInstance::create([
                'definition_id' => $purchase->id, 'version' => $purchase->version, 'steps' => $purchase->steps, 'title' => $title, 'payload' => $payload,
                'requested_by' => $world->id($who), 'requested_by_name' => $world->name($who),
            ]);
            WorkflowInstanceEvent::create(['instance_id' => $instance->id, 'kind' => 'started', 'message' => "Started {$purchase->name} v{$purchase->version}", 'actor_name' => $world->name($who)]);
            // The app's own engine moves the request on, exactly as it does for a real one.
            WorkflowEngine::advance($instance);
            if ($decision) {
                WorkflowEngine::decide(WorkflowApproval::where('instance_id', $instance->id)->firstOrFail(), $world->users['owner'], $decision, $comment);
            }
        }
    }

    /**
     * @param  list<array<string, mixed>>  $steps
     * @param  list<array<string, mixed>>  $fields
     */
    private function define(DemoWorld $world, string $key, string $name, string $description, bool $active, array $steps, array $fields): WorkflowDefinition
    {
        return WorkflowDefinition::create([
            'key' => $key, 'name' => $name, 'description' => $description, 'is_active' => $active, 'steps' => WorkflowEngine::validateSteps($steps), 'fields' => $fields, 'created_by' => $world->id('owner'),
        ]);
    }
}
