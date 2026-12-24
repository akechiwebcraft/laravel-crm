<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\Company;
use App\Models\Contact;
use App\Models\Lead;

/**
 * Wire shapes for the CRM module: camelCase keys, lowercase status values,
 * money as integer cents + currency. Mirrors the Node SDK's Lead/Contact/
 * Company types except for `value` -> `valueCents` and
 * `annualRevenue` -> `annualRevenueCents`.
 */
final class CrmPresenter
{
    public static function lead(Lead $l): array
    {
        return [
            'id' => $l->id,
            'name' => $l->name,
            'company' => $l->company,
            'title' => $l->title,
            'email' => $l->email,
            'phone' => $l->phone,
            'status' => strtolower($l->status),
            'source' => $l->source,
            'ownerName' => $l->owner_name,
            'score' => $l->score,
            'valueCents' => $l->value_cents,
            'currency' => $l->currency,
            'tags' => $l->tags ?? [],
            'convertedContactId' => $l->converted_contact_id,
            'customFields' => (object) ($l->custom_fields ?? []),
            'lastActivityAt' => $l->last_activity_at?->toIso8601String(),
            'createdAt' => $l->created_at?->toIso8601String(),
            'updatedAt' => $l->updated_at?->toIso8601String(),
        ];
    }

    public static function contact(Contact $c): array
    {
        return [
            'id' => $c->id,
            'firstName' => $c->first_name,
            'lastName' => $c->last_name,
            'name' => $c->name,
            'email' => $c->email,
            'phone' => $c->phone,
            'title' => $c->title,
            'company' => $c->company,
            'companyId' => $c->company_id,
            'ownerName' => $c->owner_name,
            'status' => strtolower($c->status),
            'tags' => $c->tags ?? [],
            'avatarUrl' => $c->avatar_url,
            'customFields' => (object) ($c->custom_fields ?? []),
            'lastActivityAt' => $c->last_activity_at?->toIso8601String(),
            'createdAt' => $c->created_at?->toIso8601String(),
            'updatedAt' => $c->updated_at?->toIso8601String(),
        ];
    }

    public static function company(Company $c): array
    {
        return [
            'id' => $c->id,
            'name' => $c->name,
            'domain' => $c->domain,
            'website' => $c->website,
            'industry' => $c->industry,
            'size' => $c->size,
            'location' => $c->location,
            'ownerName' => $c->owner_name,
            'status' => strtolower($c->status),
            'annualRevenueCents' => $c->annual_revenue_cents,
            'currency' => $c->currency,
            'tags' => $c->tags ?? [],
            'contactCount' => $c->contacts_count ?? null,
            'customFields' => (object) ($c->custom_fields ?? []),
            'lastActivityAt' => $c->last_activity_at?->toIso8601String(),
            'createdAt' => $c->created_at?->toIso8601String(),
            'updatedAt' => $c->updated_at?->toIso8601String(),
        ];
    }
}
