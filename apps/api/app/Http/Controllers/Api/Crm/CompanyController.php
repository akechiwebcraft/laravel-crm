<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\Company;
use App\Support\ApiResponse;
use App\Support\CustomFields;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Ported from services/crm-service/src/modules/companies (CRUD + filters +
 * the company's contacts).
 */
class CompanyController extends CrmController
{
    public const FIELDS = [
        'name' => 'name', 'domain' => 'domain', 'website' => 'website', 'industry' => 'industry',
        'size' => 'size', 'location' => 'location', 'ownerName' => 'owner_name', 'status' => 'status',
        'annualRevenueCents' => 'annual_revenue_cents', 'currency' => 'currency', 'tags' => 'tags',
        'customFields' => 'custom_fields',
    ];

    private const SORTABLE = [
        'name' => 'name', 'industry' => 'industry', 'createdAt' => 'created_at',
        'updatedAt' => 'updated_at', 'annualRevenueCents' => 'annual_revenue_cents', 'status' => 'status',
        'lastActivityAt' => 'last_activity_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = $this->filtered($request)->withCount('contacts');
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, CrmPresenter::company(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(creating: true));

        $columns = $this->toColumns($data, self::FIELDS);
        $columns['custom_fields'] = CustomFields::apply('company', $data['customFields'] ?? null, [], true);
        $company = Company::create($columns + ['created_by' => $request->user()->id]);
        $this->audit->record('crm', 'crm.company', $company->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(CrmPresenter::company($company->refresh()), 'Company created');
    }

    public function show(string $id): JsonResponse
    {
        return ApiResponse::ok(CrmPresenter::company(Company::withCount('contacts')->findOrFail($id)));
    }

    public function contacts(Request $request, string $id): JsonResponse
    {
        $company = Company::findOrFail($id);
        $query = $company->contacts()->getQuery();
        Pagination::applySort($query, $request->query('sort'), ['name' => 'name', 'createdAt' => 'created_at']);

        [$items, $meta] = Pagination::paginate($query, $request, CrmPresenter::contact(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $company = Company::findOrFail($id);
        $data = $request->validate($this->rules(creating: false));
        $this->assertNotStale($company, $request);

        $columns = $this->toColumns($data, self::FIELDS);
        $custom = CustomFields::apply('company', $data['customFields'] ?? null, $company->custom_fields ?? [], false);
        unset($columns['custom_fields']);
        if ($custom !== null) {
            $columns['custom_fields'] = $custom;
        }
        $company->update($columns);
        $this->audit->record('crm', 'crm.company', $company->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(CrmPresenter::company($company->refresh()->loadCount('contacts')), 'Company updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $company = Company::findOrFail($id);
        $company->delete();
        $this->audit->record('crm', 'crm.company', $company->id, 'DELETE');

        return ApiResponse::ok(null, 'Company deleted');
    }

    /** The list's filters (status, industry, search); export uses the same ones. */
    public function filtered(Request $request): Builder
    {
        $query = Company::query();
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Company::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($industry = $request->query('industry')) {
            $query->where('industry', $industry);
        }
        $this->applySearch($query, $request->query('search'), ['name', 'domain']);

        return $query;
    }

    /** @return array<string, mixed> */
    public function rules(bool $creating): array
    {
        return [
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'min:1', 'max:160'],
            'domain' => ['nullable', 'string', 'max:255'],
            'website' => ['nullable', 'url', 'max:255'],
            'industry' => ['nullable', 'string', 'max:120'],
            'size' => ['nullable', 'string', 'max:20'],
            'location' => ['nullable', 'string', 'max:160'],
            'ownerName' => ['nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'string', Rule::in(['prospect', 'customer', 'partner', 'churned', ...Company::STATUSES])],
            'annualRevenueCents' => ['nullable', 'integer', 'min:0'],
            'currency' => ['nullable', 'string', 'size:3', 'required_with:annualRevenueCents'],
            'tags' => ['sometimes', 'array', 'max:50'],
            'tags.*' => ['string', 'max:50'],
            'customFields' => ['sometimes', 'array'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }
}
