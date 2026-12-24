<?php

namespace App\Http\Controllers\Api\Settings;

use App\Authorization\GrantResolver;
use App\Authorization\ModuleRegistry;
use App\Authorization\PermissionMatcher;
use App\Http\Controllers\Api\ApiController;
use App\Models\CustomFieldDefinition;
use App\Models\TenantModule;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Workspace settings: module switches (feature-flags-service, per
 * workspace), custom fields (metadata-service) and API keys
 * (api-management-service, as scoped Sanctum tokens).
 */
class SettingsController extends ApiController
{
    // ── Modules ────────────────────────────────────────────────────────────

    public function modules(): JsonResponse
    {
        $off = TenantModule::where('enabled', false)->pluck('module')->all();

        return ApiResponse::ok(collect(ModuleRegistry::MODULES)->map(fn ($m, $key) => [
            'key' => $key, 'label' => $m[0], 'description' => $m[1], 'enabled' => ! in_array($key, $off, true),
        ])->values());
    }

    public function setModule(Request $request, GrantResolver $grants, string $module): JsonResponse
    {
        if (! isset(ModuleRegistry::MODULES[$module])) {
            throw new NotFoundHttpException('Unknown module.');
        }
        $enabled = $request->validate(['enabled' => ['required', 'boolean']])['enabled'];
        if ($enabled) {
            TenantModule::where('module', $module)->delete();
        } else {
            TenantModule::updateOrCreate(['module' => $module], ['enabled' => false, 'updated_by' => $request->user()->id]);
        }
        $grants->forgetTenant($this->tenantId());
        $this->audit->record('settings', 'settings.module', $module, $enabled ? 'ENABLE' : 'DISABLE');

        return $this->modules();
    }

    // ── Custom fields ──────────────────────────────────────────────────────

    /** Any signed-in member: the record forms need the definitions to render. */
    public function fields(Request $request): JsonResponse
    {
        $entity = $request->validate(['entity' => ['nullable', Rule::in(CustomFieldDefinition::ENTITIES)]])['entity'] ?? null;
        $q = CustomFieldDefinition::query()->orderBy('entity')->orderBy('sort_order')->orderBy('label');
        if ($entity) {
            $q->where('entity', $entity);
        }
        if (! $this->allows('settings.fields')) {
            $q->where('archived', false);
        }

        return ApiResponse::ok($q->get()->map(self::presentField(...))->values());
    }

    public function storeField(Request $request): JsonResponse
    {
        $data = $request->validate([
            'entity' => ['required', Rule::in(CustomFieldDefinition::ENTITIES)],
            'key' => ['required', 'string', 'regex:/^[a-z][a-z0-9_]{0,39}$/'],
            'label' => ['required', 'string', 'max:80'],
            'type' => ['required', Rule::in(CustomFieldDefinition::TYPES)],
            'required' => ['sometimes', 'boolean'],
            'options' => ['sometimes', 'nullable', 'array', 'max:50'],
            'helpText' => ['nullable', 'string', 'max:200'],
        ], ['key.regex' => 'Use lower-case letters, digits and _ (starting with a letter).']);
        if (CustomFieldDefinition::where('entity', $data['entity'])->where('key', $data['key'])->exists()) {
            throw ValidationException::withMessages(['key' => 'That key is already used on this record type.']);
        }
        if (CustomFieldDefinition::where('entity', $data['entity'])->count() >= 50) {
            throw new ConflictHttpException('A record type can have at most 50 custom fields.');
        }
        $field = CustomFieldDefinition::create([
            'entity' => $data['entity'], 'key' => $data['key'], 'label' => trim($data['label']), 'type' => $data['type'],
            'required' => $data['required'] ?? false, 'options' => self::options($data['type'], $data['options'] ?? null),
            'help_text' => $data['helpText'] ?? null, 'sort_order' => CustomFieldDefinition::where('entity', $data['entity'])->max('sort_order') + 1,
        ]);
        $this->audit->record('settings', 'settings.custom_field', $field->id, 'CREATE', ['entity' => $field->entity, 'key' => $field->key]);

        return ApiResponse::created(self::presentField($field), 'Field added');
    }

    /** The key and type never change: stored values depend on them. */
    public function updateField(Request $request, string $id): JsonResponse
    {
        $field = CustomFieldDefinition::findOrFail($id);
        $data = $request->validate([
            'label' => ['sometimes', 'string', 'max:80'],
            'required' => ['sometimes', 'boolean'],
            'options' => ['sometimes', 'nullable', 'array', 'max:50'],
            'helpText' => ['nullable', 'string', 'max:200'],
            'archived' => ['sometimes', 'boolean'],
            'sortOrder' => ['sometimes', 'integer', 'min:0', 'max:1000'],
            'key' => ['prohibited'], 'type' => ['prohibited'],
        ]);
        $columns = $this->toColumns($data, ['label' => 'label', 'required' => 'required', 'helpText' => 'help_text', 'archived' => 'archived', 'sortOrder' => 'sort_order']);
        if (array_key_exists('options', $data)) {
            $columns['options'] = self::options($field->type, $data['options']);
        }
        $field->update($columns);
        $this->audit->record('settings', 'settings.custom_field', $field->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentField($field), 'Field saved');
    }

    /** Deleting also erases the values stored under it, so it is refused while any record has one: archive instead. */
    public function destroyField(string $id): JsonResponse
    {
        $field = CustomFieldDefinition::findOrFail($id);
        $table = ['lead' => 'leads', 'contact' => 'contacts', 'company' => 'companies'][$field->entity];
        $used = DB::table($table)->where('tenant_id', $this->tenantId())->whereNotNull('custom_fields')->pluck('custom_fields')
            ->contains(fn ($json) => array_key_exists($field->key, (array) json_decode((string) $json, true)));
        if ($used) {
            throw new ConflictHttpException('Some records have a value in this field. Archive it instead.');
        }
        $field->delete();
        $this->audit->record('settings', 'settings.custom_field', $field->id, 'DELETE');

        return ApiResponse::ok(null, 'Field deleted');
    }

    // ── API keys ───────────────────────────────────────────────────────────

    /** settings.apikeys sees the workspace's keys; the secret itself is shown once, at creation. */
    public function apiKeys(): JsonResponse
    {
        $this->refuseApiKeyCaller();
        $keys = PersonalAccessToken::query()->where('tenant_id', $this->tenantId())->where('name', 'like', 'api:%')->latest()->get();
        $names = User::whereIn('id', $keys->pluck('tokenable_id'))->pluck('name', 'id');

        return ApiResponse::ok($keys->map(fn (PersonalAccessToken $k) => [
            'id' => (string) $k->id, 'name' => substr($k->name, 4), 'scopes' => $k->abilities, 'ownerName' => $names[$k->tokenable_id] ?? null,
            'lastUsedAt' => $k->last_used_at?->toIso8601String(), 'expiresAt' => $k->expires_at?->toIso8601String(),
            'expired' => $k->expires_at?->isPast() ?? false, 'createdAt' => $k->created_at?->toIso8601String(),
        ])->values());
    }

    /**
     * A key acts as the person who made it, limited to the scopes picked —
     * and never more than that person holds, now or later (both checks run on
     * every request).
     */
    public function createApiKey(Request $request, GrantResolver $grants): JsonResponse
    {
        $this->refuseApiKeyCaller();
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:60'],
            'scopes' => ['required', 'array', 'min:1', 'max:60'],
            'scopes.*' => ['string', 'max:80', 'distinct'],
            'expiresInDays' => ['required', 'integer', 'min:1', 'max:365'],
        ]);
        $catalog = array_keys(config('permissions.catalog'));
        $mine = $grants->resolve($request->user()->id, $this->tenantId())['permissions'];
        foreach ($data['scopes'] as $i => $scope) {
            if ($scope === '*' || ! in_array($scope, $catalog, true)) {
                throw ValidationException::withMessages(["scopes.{$i}" => "\"{$scope}\" is not a permission."]);
            }
            if (! PermissionMatcher::any($mine, $scope)) {
                throw ValidationException::withMessages(["scopes.{$i}" => "You do not hold {$scope}, so a key of yours cannot either."]);
            }
        }
        $expires = now()->addDays($data['expiresInDays']);
        $token = $request->user()->createToken('api:'.trim($data['name']), array_values($data['scopes']), $expires);
        $token->accessToken->forceFill(['tenant_id' => $this->tenantId()])->save();
        $this->audit->record('settings', 'settings.api_key', (string) $token->accessToken->id, 'CREATE', ['scopes' => $data['scopes']]);

        return ApiResponse::created([
            'id' => (string) $token->accessToken->id, 'name' => trim($data['name']), 'scopes' => $data['scopes'],
            'expiresAt' => $expires->toIso8601String(), 'secret' => $token->plainTextToken,
        ], 'Key created. Copy it now: it will not be shown again.');
    }

    public function revokeApiKey(Request $request, string $id): JsonResponse
    {
        $this->refuseApiKeyCaller();
        $key = PersonalAccessToken::query()->where('tenant_id', $this->tenantId())->where('name', 'like', 'api:%')->find($id);
        if (! $key) {
            throw new NotFoundHttpException('Key not found.');
        }
        $key->delete();
        $this->audit->record('settings', 'settings.api_key', $id, 'REVOKE');

        return ApiResponse::ok(null, 'Key revoked');
    }

    /** The permission catalog, for picking key scopes. */
    public function catalog(): JsonResponse
    {
        return ApiResponse::ok(collect(config('permissions.catalog'))->map(fn ($p, $key) => ['key' => $key, 'module' => $p['module'], 'description' => $p['description']])->values());
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** A key cannot mint or manage keys, whatever its scopes. */
    private function refuseApiKeyCaller(): void
    {
        $token = request()->user()?->currentAccessToken();
        if ($token instanceof PersonalAccessToken && str_starts_with((string) $token->name, 'api:')) {
            throw new AccessDeniedHttpException('API keys cannot manage API keys. Sign in to do this.');
        }
    }

    /** @return list<array{value: string, label: string}>|null */
    private static function options(string $type, ?array $options): ?array
    {
        if (! in_array($type, ['select', 'multiselect'], true)) {
            return null;
        }
        $out = [];
        foreach ((array) $options as $o) {
            $label = trim((string) (is_array($o) ? ($o['label'] ?? $o['value'] ?? '') : $o));
            if ($label === '') {
                continue;
            }
            $value = is_array($o) && ! empty($o['value']) ? (string) $o['value'] : $label;
            $out[$value] = ['value' => mb_substr($value, 0, 80), 'label' => mb_substr($label, 0, 80)];
        }
        if (! $out) {
            throw ValidationException::withMessages(['options' => 'A choice field needs at least one option.']);
        }

        return array_values($out);
    }

    /** @return array<string, mixed> */
    private static function presentField(CustomFieldDefinition $f): array
    {
        return [
            'id' => $f->id, 'entity' => $f->entity, 'key' => $f->key, 'label' => $f->label, 'type' => $f->type, 'required' => $f->required,
            'options' => $f->options ?? [], 'helpText' => $f->help_text, 'archived' => $f->archived, 'sortOrder' => $f->sort_order,
        ];
    }
}
