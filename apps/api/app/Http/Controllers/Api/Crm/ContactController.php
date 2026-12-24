<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\Contact;
use App\Support\ApiResponse;
use App\Support\CustomFields;
use App\Support\Pagination;
use App\Tenancy\CurrentTenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Ported from services/crm-service/src/modules/contacts (CRUD + filters).
 */
class ContactController extends CrmController
{
    public const FIELDS = [
        'firstName' => 'first_name', 'lastName' => 'last_name', 'name' => 'name', 'email' => 'email',
        'phone' => 'phone', 'title' => 'title', 'company' => 'company', 'companyId' => 'company_id',
        'ownerName' => 'owner_name', 'status' => 'status', 'tags' => 'tags', 'avatarUrl' => 'avatar_url',
        'customFields' => 'custom_fields',
    ];

    private const SORTABLE = [
        'name' => 'name', 'email' => 'email', 'company' => 'company',
        'createdAt' => 'created_at', 'updatedAt' => 'updated_at', 'status' => 'status',
        'lastActivityAt' => 'last_activity_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = $this->filtered($request);
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, CrmPresenter::contact(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request, CurrentTenant $tenant): JsonResponse
    {
        $data = $request->validate($this->rules($tenant, creating: true));

        $columns = $this->toColumns($data, self::FIELDS);
        $columns['custom_fields'] = CustomFields::apply('contact', $data['customFields'] ?? null, [], true);
        $contact = Contact::create($columns + ['created_by' => $request->user()->id]);
        $this->audit->record('crm', 'crm.contact', $contact->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(CrmPresenter::contact($contact->refresh()), 'Contact created');
    }

    public function show(string $id): JsonResponse
    {
        return ApiResponse::ok(CrmPresenter::contact(Contact::findOrFail($id)));
    }

    public function update(Request $request, CurrentTenant $tenant, string $id): JsonResponse
    {
        $contact = Contact::findOrFail($id);
        $data = $request->validate($this->rules($tenant, creating: false));
        $this->assertNotStale($contact, $request);

        $columns = $this->toColumns($data, self::FIELDS);
        $custom = CustomFields::apply('contact', $data['customFields'] ?? null, $contact->custom_fields ?? [], false);
        unset($columns['custom_fields']);
        if ($custom !== null) {
            $columns['custom_fields'] = $custom;
        }
        $contact->update($columns);
        $this->audit->record('crm', 'crm.contact', $contact->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(CrmPresenter::contact($contact->refresh()), 'Contact updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $contact = Contact::findOrFail($id);
        $contact->delete();
        $this->audit->record('crm', 'crm.contact', $contact->id, 'DELETE');

        return ApiResponse::ok(null, 'Contact deleted');
    }

    /** The list's filters (status, company, search); export uses the same ones. */
    public function filtered(Request $request): Builder
    {
        $query = Contact::query();
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Contact::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($companyId = $request->query('companyId')) {
            $query->where('company_id', $companyId);
        }
        $this->applySearch($query, $request->query('search'), ['name', 'email', 'company']);

        return $query;
    }

    /** @return array<string, mixed> */
    public function rules(CurrentTenant $tenant, bool $creating): array
    {
        return [
            // A contact needs at least some name.
            'firstName' => [$creating ? 'required_without_all:lastName,name' : 'sometimes', 'nullable', 'string', 'max:80'],
            'lastName' => ['nullable', 'string', 'max:80'],
            'name' => ['nullable', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'title' => ['nullable', 'string', 'max:120'],
            'company' => ['nullable', 'string', 'max:160'],
            // Must be a live company in the caller's own tenant.
            'companyId' => ['nullable', 'uuid', Rule::exists('companies', 'id')
                ->where('tenant_id', $tenant->id())
                ->whereNull('deleted_at')],
            'ownerName' => ['nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'string', Rule::in(['active', 'inactive', 'lead', ...Contact::STATUSES])],
            'tags' => ['sometimes', 'array', 'max:50'],
            'tags.*' => ['string', 'max:50'],
            'avatarUrl' => ['nullable', 'url', 'max:255'],
            'customFields' => ['sometimes', 'array'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }
}
