<?php

namespace App\Assistant;

/**
 * The language model behind the assistant. Bound only when one is configured;
 * with none bound the assistant says so instead of inventing replies.
 */
interface ChatModel
{
    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @return array{text: string, stopReason: string|null, model: string, inputTokens: int, outputTokens: int}
     *
     * @throws AssistantUnavailable when the provider fails or declines
     */
    public function reply(string $system, array $messages): array;

    public function model(): string;
}
