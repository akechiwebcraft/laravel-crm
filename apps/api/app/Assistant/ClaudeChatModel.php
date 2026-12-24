<?php

namespace App\Assistant;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Core\Exceptions\AuthenticationException;
use Anthropic\Core\Exceptions\BadRequestException;
use Anthropic\Core\Exceptions\OverloadedException;
use Anthropic\Core\Exceptions\PermissionDeniedException;
use Anthropic\Core\Exceptions\RateLimitException;
use Illuminate\Support\Facades\Log;

/** ChatModel backed by the Claude Messages API through the official SDK. */
class ClaudeChatModel implements ChatModel
{
    private Client $client;

    public function __construct(string $apiKey, private string $model)
    {
        $this->client = new Client(apiKey: $apiKey);
    }

    public function model(): string
    {
        return $this->model;
    }

    public function reply(string $system, array $messages): array
    {
        try {
            $message = $this->client->messages->create(
                model: $this->model,
                maxTokens: 16000,
                // The system prompt holds the fixed instructions and is cached;
                // the per-question workspace records travel in the last user turn.
                system: [['type' => 'text', 'text' => $system, 'cacheControl' => ['type' => 'ephemeral']]],
                thinking: ['type' => 'adaptive'],
                outputConfig: ['effort' => 'low'],
                messages: $messages,
            );
        } catch (AuthenticationException|PermissionDeniedException $e) {
            Log::error('assistant: provider rejected the API key', ['error' => $e->getMessage()]);
            throw new AssistantUnavailable('The assistant is not set up correctly. Ask an administrator to check its API key.');
        } catch (RateLimitException|OverloadedException $e) {
            throw new AssistantUnavailable('The assistant is busy right now. Try again in a minute.');
        } catch (BadRequestException $e) {
            Log::warning('assistant: request rejected', ['error' => $e->getMessage()]);
            throw new AssistantUnavailable('The assistant could not take that request. Try a shorter message or a new conversation.');
        } catch (APIStatusException|APIConnectionException $e) {
            Log::warning('assistant: provider error', ['error' => $e->getMessage()]);
            throw new AssistantUnavailable('The assistant could not be reached. Try again shortly.');
        }

        if ($message->stopReason === 'refusal') {
            throw new AssistantUnavailable('The assistant declined to answer that.');
        }
        $text = '';
        foreach ($message->content as $block) {
            if ($block->type === 'text') {
                $text .= $block->text;
            }
        }
        if (trim($text) === '') {
            throw new AssistantUnavailable('The assistant returned no answer. Try again.');
        }

        return [
            'text' => $text,
            'stopReason' => $message->stopReason,
            'model' => $message->model,
            'inputTokens' => (int) $message->usage->inputTokens,
            'outputTokens' => (int) $message->usage->outputTokens,
        ];
    }
}
