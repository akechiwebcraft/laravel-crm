<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\Company;
use App\Models\Contact;
use App\Models\Lead;
use App\Support\ApiResponse;
use App\Support\CustomFields;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Ported from services/crm-service/src/modules/leads (list/create/read/
 * update/delete/convert). Bulk, import/export, custom-field validation and
 * the advanced AND/OR filter are not ported yet.
 */
class LeadController extends CrmController
{
    public const FIELDS = [
        'name' => 'name', 'company' => 'company', 'title' => 'title', 'email' => 'email',
        'phone' => 'phone', 'status' => 'status', 'source' => 'source', 'ownerName' => 'owner_name',
        'score' => 'score', 'valueCents' => 'value_cents', 'currency' => 'currency', 'tags' => 'tags',
        'customFields' => 'custom_fields',
    ];

    private const SORTABLE = [
        'name' => 'name', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
        'score' => 'score', 'valueCents' => 'value_cents', 'status' => 'status',
        'lastActivityAt' => 'last_activity_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = $this->filtered($request);
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, CrmPresenter::lead(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(creating: true));

        $columns = $this->toColumns($data, self::FIELDS);
        $columns['custom_fields'] = CustomFields::apply('lead', $data['customFields'] ?? null, [], true);
        $lead = Lead::create($columns + ['created_by' => $request->user()->id]);
        $this->audit->record('crm', 'crm.lead', $lead->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(CrmPresenter::lead($lead->refresh()), 'Lead created');
    }

    public function show(string $id): JsonResponse
    {
        return ApiResponse::ok(CrmPresenter::lead(Lead::findOrFail($id)));
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $lead = Lead::findOrFail($id);
        $data = $request->validate($this->rules(creating: false));
        $this->assertNotStale($lead, $request);

        $columns = $this->toColumns($data, self::FIELDS);
        $custom = CustomFields::apply('lead', $data['customFields'] ?? null, $lead->custom_fields ?? [], false);
        unset($columns['custom_fields']);
        if ($custom !== null) {
            $columns['custom_fields'] = $custom;
        }
        $lead->update($columns);
        $this->audit->record('crm', 'crm.lead', $lead->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(CrmPresenter::lead($lead->refresh()), 'Lead updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $lead = Lead::findOrFail($id);
        $lead->delete();
        $this->audit->record('crm', 'crm.lead', $lead->id, 'DELETE');

        return ApiResponse::ok(null, 'Lead deleted');
    }

    /**
     * POST /crm/leads/{id}/convert — creates a Contact (and finds or creates
     * the Company named on the lead), then marks the lead CONVERTED.
     * Idempotent: converting an already-converted lead returns the same ids.
     */
    public function convert(Request $request, string $id): JsonResponse
    {
        $result = DB::transaction(function () use ($request, $id) {
            $lead = Lead::lockForUpdate()->findOrFail($id);

            if ($lead->status === 'CONVERTED' && $lead->converted_contact_id) {
                $existing = Contact::find($lead->converted_contact_id);

                return ['leadId' => $lead->id, 'contactId' => $existing?->id, 'companyId' => $existing?->company_id, 'created' => false];
            }

            $companyId = null;
            if ($lead->company) {
                $company = Company::whereRaw('LOWER(name) = ?', [mb_strtolower($lead->company)])->first()
                    ?? Company::create([
                        'name' => $lead->company,
                        'owner_name' => $lead->owner_name,
                        'created_by' => $request->user()->id,
                    ]);
                $companyId = $company->id;
            }

            $parts = preg_split('/\s+/', trim($lead->name), 2);
            $contact = Contact::create([
                'first_name' => $parts[0] ?? null,
                'last_name' => $parts[1] ?? null,
                'name' => $lead->name,
                'email' => $lead->email,
                'phone' => $lead->phone,
                'title' => $lead->title,
                'company' => $lead->company,
                'company_id' => $companyId,
                'owner_name' => $lead->owner_name,
                'status' => 'ACTIVE',
                'created_by' => $request->user()->id,
            ]);

            // System-owned columns: deliberately not mass-assignable.
            $lead->forceFill(['status' => 'CONVERTED', 'converted_contact_id' => $contact->id])->save();

            return ['leadId' => $lead->id, 'contactId' => $contact->id, 'companyId' => $companyId, 'created' => true];
        });

        if ($result['created']) {
            $this->audit->record('crm', 'crm.lead', $result['leadId'], 'CONVERT', [
                'contactId' => $result['contactId'],
                'companyId' => $result['companyId'],
            ]);
        }
        unset($result['created']);

        return ApiResponse::ok($result, 'Lead converted');
    }

    /** The list's filters (status, source, search); export uses the same ones. */
    public function filtered(Request $request): Builder
    {
        $query = Lead::query();
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Lead::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($source = $request->query('source')) {
            $query->where('source', $source);
        }
        $this->applySearch($query, $request->query('search'), ['name', 'company', 'email']);

        return $query;
    }

    /** @return array<string, mixed> */
    public function rules(bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes';

        return [
            'name' => [$req, 'string', 'min:1', 'max:160'],
            'company' => ['nullable', 'string', 'max:160'],
            'title' => ['nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            // CONVERTED is only reachable through the convert endpoint.
            'status' => ['sometimes', 'string', Rule::in(['new', 'contacted', 'qualified', 'unqualified', 'NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED'])],
            'source' => ['nullable', 'string', 'max:60'],
            'ownerName' => ['nullable', 'string', 'max:120'],
            'score' => ['nullable', 'integer', 'min:0', 'max:100'],
            'valueCents' => ['nullable', 'integer', 'min:0'],
            'currency' => ['nullable', 'string', 'size:3', 'required_with:valueCents'],
            'tags' => ['sometimes', 'array', 'max:50'],
            'tags.*' => ['string', 'max:50'],
            'customFields' => ['sometimes', 'array'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }
}
