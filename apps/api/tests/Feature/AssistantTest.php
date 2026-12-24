<?php

namespace Tests\Feature;

use App\Assistant\AssistantUnavailable;
use App\Assistant\ChatModel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AssistantTest extends TestCase
{
    use RefreshDatabase;

    public function test_without_a_model_the_assistant_says_so_instead_of_answering(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant, 'member'), $tenant);

        $this->getJson('/api/v1/assistant/status')->assertOk()->assertJsonPath('data.configured', false);
        $this->postJson('/api/v1/assistant/chat', ['message' => 'hello'])->assertStatus(503);
        $this->getJson('/api/v1/assistant/conversations')->assertJsonCount(0, 'data');
    }

    public function test_replies_are_grounded_on_records_the_caller_can_see_and_kept_private(): void
    {
        $fake = new class implements ChatModel
        {
            /** @var list<array{system: string, messages: array}> */
            public array $calls = [];

            public bool $fail = false;

            public function reply(string $system, array $messages): array
            {
                if ($this->fail) {
                    throw new AssistantUnavailable('busy');
                }
                $this->calls[] = ['system' => $system, 'messages' => $messages];

                return ['text' => 'Answer '.count($this->calls), 'stopReason' => 'end_turn', 'model' => 'test-model', 'inputTokens' => 10, 'outputTokens' => 5];
            }

            public function model(): string
            {
                return 'test-model';
            }
        };
        $this->app->instance(ChatModel::class, $fake);

        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $viewer = $this->makeMember($tenant, 'viewer');
        $other = $this->makeTenant('globex');
        $outsider = $this->makeMember($other, 'admin');

        $this->actingInTenant($outsider, $other);
        $this->postJson('/api/v1/crm/leads', ['name' => 'Zephyr Globex Lead'])->assertCreated();

        $this->actingInTenant($admin, $tenant);
        $this->postJson('/api/v1/crm/leads', ['name' => 'Zephyr Holdings'])->assertCreated();
        $this->getJson('/api/v1/assistant/status')->assertJsonPath('data.configured', true);

        $first = $this->postJson('/api/v1/assistant/chat', ['message' => 'What do we know about Zephyr?'])
            ->assertOk()
            ->assertJsonPath('data.messages.1.content', 'Answer 1')
            ->assertJsonPath('data.messages.1.sources.0.title', 'Zephyr Holdings');
        $conversationId = $first->json('data.id');
        $prompt = $fake->calls[0]['messages'][0]['content'];
        $this->assertStringContainsString('Zephyr Holdings', $prompt);
        $this->assertStringNotContainsString('Globex', $prompt, 'another workspace leaked into the prompt');

        // Follow-ups carry the history; only the stored question, not the record block, is replayed.
        $this->postJson('/api/v1/assistant/chat', ['conversationId' => $conversationId, 'message' => 'And the next step?'])
            ->assertOk()->assertJsonCount(4, 'data.messages');
        $second = $fake->calls[1]['messages'];
        $this->assertSame(['user', 'assistant', 'user'], array_column($second, 'role'));
        $this->assertSame('What do we know about Zephyr?', $second[0]['content']);

        // A failed reply stores nothing.
        $fake->fail = true;
        $this->postJson('/api/v1/assistant/chat', ['conversationId' => $conversationId, 'message' => 'again'])->assertStatus(503);
        $this->getJson("/api/v1/assistant/conversations/{$conversationId}")->assertJsonCount(4, 'data.messages');
        $fake->fail = false;

        // Viewers may chat, but records outside their permissions never reach the model.
        $this->actingInTenant($viewer, $tenant);
        $this->getJson("/api/v1/assistant/conversations/{$conversationId}")->assertNotFound();
        $this->getJson('/api/v1/assistant/conversations')->assertJsonCount(0, 'data');

        // Switching the module off removes the assistant.
        $this->actingInTenant($admin, $tenant);
        $this->putJson('/api/v1/settings/modules/assistant', ['enabled' => false])->assertOk();
        $this->postJson('/api/v1/assistant/chat', ['message' => 'Zephyr'])->assertForbidden();
        $this->putJson('/api/v1/settings/modules/assistant', ['enabled' => true])->assertOk();

        $this->deleteJson("/api/v1/assistant/conversations/{$conversationId}")->assertOk();
        $this->getJson('/api/v1/assistant/conversations')->assertJsonCount(0, 'data');
    }
}
