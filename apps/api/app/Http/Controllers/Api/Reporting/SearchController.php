<?php

namespace App\Http\Controllers\Api\Reporting;

use App\Http\Controllers\Api\ApiController;
use App\Models\Company;
use App\Models\Contact;
use App\Models\Deal;
use App\Models\Employee;
use App\Models\Invoice;
use App\Models\KbArticle;
use App\Models\Lead;
use App\Models\Project;
use App\Models\SearchQuery;
use App\Models\Task;
use App\Models\Ticket;
use App\Models\WbsPlan;
use App\Support\ApiResponse;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Global search (search-service), straight over the live tables rather than
 * a denormalised index, so nothing can be stale or outlive its record.
 *
 * Trimmed by permission per type, and by the same row rules each module
 * applies: a reporter only finds their own tickets, a reader only published
 * articles. A type the caller may not read is silently absent, never a 403.
 */
class SearchController extends ApiController
{
    /** type => [label, permission] */
    public const TYPES = [
        'lead' => ['Leads', 'crm.lead.read'],
        'contact' => ['Contacts', 'crm.contact.read'],
        'company' => ['Companies', 'crm.company.read'],
        'deal' => ['Deals', 'sales.read'],
        'project' => ['Projects', 'project.read'],
        'task' => ['Tasks', 'task.read'],
        'ticket' => ['Tickets', 'help.read'],
        'article' => ['Articles', 'kb.article.read'],
        'employee' => ['People', 'employee.read'],
        'invoice' => ['Invoices', 'billing.invoice.read'],
        'wbs' => ['WBS plans', 'wbs.read'],
    ];

    public function search(Request $request): JsonResponse
    {
        $data = $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:100'],
            'type' => ['nullable', 'string'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);
        $q = trim($data['q']);
        $types = array_keys(array_filter(self::TYPES, fn ($t) => $this->allows($t[1])));
        if (! empty($data['type'])) {
            $types = in_array($data['type'], $types, true) ? [$data['type']] : [];
        }
        $limit = $data['limit'] ?? (count($types) === 1 ? 25 : 5);

        $groups = [];
        $total = 0;
        foreach ($types as $type) {
            [$hits, $count] = $this->searchType($type, $q, $limit);
            if ($count > 0) {
                $groups[] = ['type' => $type, 'label' => self::TYPES[$type][0], 'total' => $count, 'hits' => $hits];
                $total += $count;
            }
        }
        SearchQuery::create(['user_id' => $request->user()->id, 'q' => mb_substr($q, 0, 200), 'type' => $data['type'] ?? null, 'result_count' => $total]);

        return ApiResponse::ok(['query' => $q, 'total' => $total, 'groups' => $groups]);
    }

    /**
     * Records matching any significant word of a free-text question, across
     * the types the caller may read, with each type's own row rules. Used to
     * ground the assistant; not logged as a search.
     *
     * @return list<array<string, mixed>>
     */
    public function lookup(string $text, int $max = 12): array
    {
        $words = array_values(array_unique(array_filter(
            preg_split('/[^\p{L}\p{N}@.\-]+/u', mb_strtolower($text)) ?: [],
            fn ($w) => mb_strlen($w) >= 3 && ! in_array($w, self::STOP_WORDS, true),
        )));
        usort($words, fn ($a, $b) => mb_strlen($b) <=> mb_strlen($a));
        $types = array_keys(array_filter(self::TYPES, fn ($t) => $this->allows($t[1])));
        $found = [];
        foreach (array_slice($words, 0, 4) as $word) {
            foreach ($types as $type) {
                foreach ($this->searchType($type, $word, 3)[0] as $hit) {
                    $found[$type.':'.$hit['id']] ??= $hit;
                    if (count($found) >= $max) {
                        return array_values($found);
                    }
                }
            }
        }

        return array_values($found);
    }

    private const STOP_WORDS = ['the', 'and', 'for', 'what', 'which', 'who', 'whom', 'how', 'many', 'much', 'with', 'from', 'this', 'that', 'are', 'was', 'were', 'have', 'has', 'show', 'list', 'tell', 'about', 'any', 'all', 'our', 'their', 'there', 'status', 'please', 'can', 'you', 'give', 'into', 'does', 'did', 'when', 'where', 'why', 'kya', 'hai', 'hain', 'kaun', 'kitne', 'mera', 'meri', 'mere'];

    /** The caller's last distinct searches. */
    public function recent(Request $request): JsonResponse
    {
        // created_at has one-second resolution on MySQL; the time-ordered UUID breaks ties.
        $rows = SearchQuery::where('user_id', $request->user()->id)->latest('created_at')->orderByDesc('id')->limit(50)->pluck('q');

        return ApiResponse::ok($rows->unique(fn ($q) => mb_strtolower($q))->take(8)->values());
    }

    public function clearRecent(Request $request): JsonResponse
    {
        SearchQuery::where('user_id', $request->user()->id)->delete();

        return ApiResponse::ok(null, 'Search history cleared');
    }

    /** @return array{0: list<array<string, mixed>>, 1: int} */
    private function searchType(string $type, string $q, int $limit): array
    {
        $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($q)).'%';
        $match = function (Builder $query, array $columns) use ($like) {
            $query->where(function (Builder $w) use ($columns, $like) {
                foreach ($columns as $c) {
                    $w->orWhereRaw("LOWER({$c}) LIKE ? ESCAPE '!'", [$like]);
                }
            });
        };
        $me = request()->user()->id;

        [$query, $present] = match ($type) {
            'lead' => [tap(Lead::query(), fn ($b) => $match($b, ['name', 'company', 'email'])),
                fn (Lead $r) => [$r->name, implode(' · ', array_filter([$r->company, $r->email])), '/crm/leads?search='.rawurlencode($r->name)]],
            'contact' => [tap(Contact::query(), fn ($b) => $match($b, ['name', 'email', 'company'])),
                fn (Contact $r) => [$r->name, implode(' · ', array_filter([$r->title, $r->company, $r->email])), '/crm/contacts?search='.rawurlencode($r->name)]],
            'company' => [tap(Company::query(), fn ($b) => $match($b, ['name', 'domain', 'industry'])),
                fn (Company $r) => [$r->name, implode(' · ', array_filter([$r->industry, $r->domain])), '/crm/companies?search='.rawurlencode($r->name)]],
            'deal' => [tap(Deal::query(), fn ($b) => $match($b, ['name', 'account'])),
                fn (Deal $r) => [$r->name, implode(' · ', array_filter([$r->account, $r->stage])), "/sales/deals/{$r->id}"]],
            'project' => [tap(Project::query(), fn ($b) => $match($b, ['name', 'code', 'client_name'])),
                fn (Project $r) => [$r->name, implode(' · ', array_filter([$r->code, $r->client_name])), "/projects/{$r->id}"]],
            'task' => [tap(Task::query(), fn ($b) => $match($b, ['title'])),
                fn (Task $r) => [$r->title, implode(' · ', array_filter([strtolower($r->status), $r->assignee_name])), '/tasks?search='.rawurlencode($r->title)]],
            'ticket' => [tap(Ticket::query(), function ($b) use ($match, $me) {
                $match($b, ['subject']);
                if (! $this->allows('help.update')) {
                    $b->where('reporter_id', $me);
                }
            }), fn (Ticket $r) => ["#{$r->number} {$r->subject}", strtolower($r->status), "/help/tickets/{$r->id}"]],
            'article' => [tap(KbArticle::query(), function ($b) use ($match) {
                $match($b, ['title', 'summary']);
                if (! $this->allows('kb.article.update')) {
                    $b->where('status', 'PUBLISHED');
                }
            }), fn (KbArticle $r) => [$r->title, $r->summary, "/kb/{$r->slug}"]],
            'employee' => [tap(Employee::query(), fn ($b) => $match($b, ['name', 'email', 'title'])),
                fn (Employee $r) => [$r->name, implode(' · ', array_filter([$r->title, $r->email])), "/hr/employees/{$r->id}"]],
            'invoice' => [tap(Invoice::query(), fn ($b) => $match($b, ['number', 'bill_to_name'])),
                fn (Invoice $r) => [$r->number ?? 'Draft invoice', implode(' · ', array_filter([$r->bill_to_name, strtolower($r->status)])), "/billing/invoices/{$r->id}"]],
            'wbs' => [tap(WbsPlan::query(), fn ($b) => $match($b, ['name'])),
                fn (WbsPlan $r) => [$r->name, strtolower(str_replace('_', ' ', $r->status)), "/wbs/{$r->id}"]],
        };

        $count = (clone $query)->count();
        $hits = $count === 0 ? [] : $query->latest('updated_at')->limit($limit)->get()->map(function ($r) use ($present, $type) {
            [$title, $subtitle, $url] = $present($r);

            return ['id' => $r->id, 'type' => $type, 'title' => $title, 'subtitle' => $subtitle ?: null, 'url' => $url];
        })->all();

        return [$hits, $count];
    }
}
