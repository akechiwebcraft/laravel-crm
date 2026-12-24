<?php

namespace App\Http\Controllers\Api;

use App\Audit\AuditLogger;
use App\Http\Controllers\Controller;
use App\Models\CrmActivity;
use App\Models\KbArticle;
use App\Models\Lead;
use App\Models\Plan;
use App\Models\Tenant;
use App\Support\ApiResponse;
use App\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * What the public marketing site reads and writes without a sign-in: the
 * plan catalog, the published help articles of the marketing workspace, and
 * the contact form (a new lead in that workspace).
 *
 * The workspace is the one named by MARKETING_TENANT (its slug). Unset, the
 * site shows no articles and the contact form is refused.
 */
class PublicSiteController extends Controller
{
    public function plans(): JsonResponse
    {
        $items = Plan::where('status', 'ACTIVE')->where('is_public', true)
            ->orderBy('sort_order')->limit(50)->get()
            ->map(fn (Plan $p) => [
                'id' => $p->id,
                'code' => $p->code,
                'name' => $p->name,
                'description' => $p->description,
                'tier' => $p->tier,
                'interval' => $p->interval,
                'priceCents' => $p->price_cents,
                'currency' => $p->currency,
                'features' => $p->features ?? [],
                'seats' => $p->seats,
                'trialDays' => $p->trial_days,
                'isPublic' => $p->is_public,
                'status' => $p->status,
                'sortOrder' => $p->sort_order,
            ])->values();

        return ApiResponse::ok($items);
    }

    public function articles(): JsonResponse
    {
        if (! $this->useMarketingTenant()) {
            return ApiResponse::ok([]);
        }
        $items = KbArticle::with('category')->where('status', 'PUBLISHED')
            ->orderByDesc('published_at')->limit(50)->get()
            ->map(self::presentArticle(...))->values();

        return ApiResponse::ok($items);
    }

    public function article(string $slug): JsonResponse
    {
        $article = $this->useMarketingTenant()
            ? KbArticle::with('category')->where('status', 'PUBLISHED')->where('slug', $slug)->first()
            : null;

        return $article
            ? ApiResponse::ok(self::presentArticle($article))
            : ApiResponse::error('Article not found', 404, 'NOT_FOUND');
    }

    public function lead(Request $request, AuditLogger $audit): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:200'],
            'email' => ['required', 'email', 'max:200'],
            'company' => ['nullable', 'string', 'max:200'],
            'phone' => ['nullable', 'string', 'max:50'],
            'message' => ['nullable', 'string', 'max:5000'],
        ]);
        if (! $this->useMarketingTenant()) {
            return ApiResponse::error('The contact form is not set up on this server.', 503, 'NOT_CONFIGURED');
        }

        $lead = DB::transaction(function () use ($data) {
            $lead = Lead::create([
                'name' => $data['name'],
                'email' => strtolower($data['email']),
                'company' => $data['company'] ?? null,
                'phone' => $data['phone'] ?? null,
                'source' => 'web',
                'status' => 'NEW',
            ]);
            $lead->forceFill(['last_activity_at' => now()])->save();
            if (! empty($data['message'])) {
                CrmActivity::create([
                    'type' => 'note',
                    'subject' => 'Website enquiry',
                    'detail' => $data['message'],
                    'direction' => 'inbound',
                    'related_type' => 'lead',
                    'related_id' => $lead->id,
                    'related_name' => $lead->name,
                ]);
            }

            return $lead;
        });
        $audit->record('crm', 'crm.lead', $lead->id, 'CREATE', ['source' => 'web']);

        return ApiResponse::created(['id' => $lead->id], 'Thanks, we will be in touch');
    }

    /** Points tenant scoping at the marketing workspace; false when there is none. */
    private function useMarketingTenant(): bool
    {
        $slug = (string) config('services.marketing.tenant');
        $tenant = $slug !== '' ? Tenant::where('slug', $slug)->where('status', 'active')->first() : null;
        app(CurrentTenant::class)->set($tenant);

        return $tenant !== null;
    }

    /** @return array<string, mixed> */
    private static function presentArticle(KbArticle $a): array
    {
        return [
            'id' => $a->id,
            'title' => $a->title,
            'slug' => $a->slug,
            'summary' => $a->summary,
            'body' => $a->body,
            'status' => $a->status,
            'category' => $a->category ? ['name' => $a->category->name, 'slug' => $a->category->slug] : null,
            'tags' => $a->tags ?? [],
            'authorName' => $a->author_name,
            'publishedAt' => $a->published_at?->toIso8601String(),
            'updatedAt' => $a->updated_at?->toIso8601String(),
        ];
    }
}
