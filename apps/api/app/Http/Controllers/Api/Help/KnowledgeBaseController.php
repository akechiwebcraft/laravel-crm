<?php

namespace App\Http\Controllers\Api\Help;

use App\Http\Controllers\Api\ApiController;
use App\Models\KbArticle;
use App\Models\KbArticleVote;
use App\Models\KbCategory;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * The workspace's knowledge base, ported from services/knowledge-base-service.
 *
 * Readers (kb.article.read) see published articles only; editors
 * (kb.article.update) also see drafts and archived ones. Slugs are unique per
 * workspace and stay put when a title changes, so links keep working.
 */
class KnowledgeBaseController extends ApiController
{
    // ── Categories ─────────────────────────────────────────────────────────

    public function categories(): JsonResponse
    {
        $editor = $this->allows('kb.article.update');
        $items = KbCategory::query()
            ->withCount(['articles' => fn (Builder $q) => $editor ? $q : $q->where('status', 'PUBLISHED')])
            ->orderBy('sort_order')->orderBy('name')->get();

        return ApiResponse::ok($items->map(fn (KbCategory $c) => [
            'id' => $c->id, 'name' => $c->name, 'slug' => $c->slug, 'description' => $c->description,
            'sortOrder' => $c->sort_order, 'articleCount' => $c->articles_count,
        ])->values());
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:300'],
            'sortOrder' => ['sometimes', 'integer', 'between:0,999'],
        ]);
        $slug = Str::slug($data['name']) ?: 'category';
        if (KbCategory::where('slug', $slug)->exists()) {
            throw ValidationException::withMessages(['name' => 'A category with that name already exists.']);
        }
        $category = KbCategory::create(['name' => trim($data['name']), 'slug' => $slug, 'description' => $data['description'] ?? null, 'sort_order' => $data['sortOrder'] ?? 0]);
        $this->audit->record('kb', 'kb.category', $category->id, 'CREATE');

        return ApiResponse::created(['id' => $category->id, 'name' => $category->name, 'slug' => $category->slug, 'description' => $category->description, 'sortOrder' => $category->sort_order, 'articleCount' => 0], 'Category added');
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        $category = KbCategory::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:300'],
            'sortOrder' => ['sometimes', 'integer', 'between:0,999'],
        ]);
        if (isset($data['name']) && KbCategory::where('name', trim($data['name']))->whereKeyNot($id)->exists()) {
            throw ValidationException::withMessages(['name' => 'A category with that name already exists.']);
        }
        $category->update($this->toColumns($data, ['name' => 'name', 'description' => 'description', 'sortOrder' => 'sort_order']));
        $this->audit->record('kb', 'kb.category', $category->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(['id' => $category->id, 'name' => $category->name], 'Category updated');
    }

    /** Articles in a deleted category become uncategorised, not deleted. */
    public function destroyCategory(string $id): JsonResponse
    {
        $category = KbCategory::findOrFail($id);
        $released = KbArticle::withTrashed()->where('category_id', $id)->update(['category_id' => null]);
        $category->delete();
        $this->audit->record('kb', 'kb.category', $id, 'DELETE', ['uncategorised' => $released]);

        return ApiResponse::ok(['uncategorised' => $released], 'Category deleted');
    }

    // ── Articles ───────────────────────────────────────────────────────────

    public function index(Request $request): JsonResponse
    {
        $query = KbArticle::with('category');
        $status = strtoupper((string) $request->query('status'));
        if (! $this->allows('kb.article.update')) {
            $query->where('status', 'PUBLISHED');
        } elseif (in_array($status, KbArticle::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($categoryId = $request->query('categoryId')) {
            $categoryId === 'none' ? $query->whereNull('category_id') : $query->where('category_id', $categoryId);
        }
        if ($request->boolean('featured')) {
            $query->where('is_featured', true);
        }
        $this->applySearch($query, $request->query('search'), ['title', 'summary', 'body']);
        Pagination::applySort($query, $request->query('sort') ?: '-updatedAt', [
            'title' => 'title', 'updatedAt' => 'updated_at', 'publishedAt' => 'published_at', 'views' => 'views', 'status' => 'status',
        ]);
        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** By id or slug. Counts a view for readers (not for editors previewing). */
    public function show(Request $request, string $idOrSlug): JsonResponse
    {
        $editor = $this->allows('kb.article.update');
        $article = KbArticle::with('category')
            ->where(fn (Builder $q) => Str::isUuid($idOrSlug) ? $q->whereKey($idOrSlug) : $q->where('slug', $idOrSlug))
            ->when(! $editor, fn (Builder $q) => $q->where('status', 'PUBLISHED'))
            ->firstOrFail();
        if (! $editor) {
            KbArticle::whereKey($article->id)->increment('views');
            $article->views++;
        }
        $vote = KbArticleVote::where('article_id', $article->id)->where('user_id', $request->user()->id)->value('helpful');

        return ApiResponse::ok(self::present($article) + [
            'body' => $article->body,
            'myVote' => $vote === null ? null : ((bool) $vote ? 'helpful' : 'not_helpful'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(false));
        $user = $request->user();
        $article = new KbArticle($this->columns($data) + ['author_id' => $user->id, 'author_name' => $user->name]);
        $article->slug = $this->uniqueSlug($data['slug'] ?? $data['title']);
        $this->stampPublished($article);
        $article->save();
        $this->audit->record('kb', 'kb.article', $article->id, 'CREATE', ['status' => $article->status]);

        return ApiResponse::created(self::present($article->load('category')) + ['body' => $article->body], 'Article saved');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $article = KbArticle::findOrFail($id);
        $this->assertNotStale($article, $request);
        $data = $request->validate($this->rules(true));
        $article->fill($this->columns($data));
        if (isset($data['slug'])) {
            $article->slug = $this->uniqueSlug($data['slug'], $article->id);
        }
        $this->stampPublished($article);
        $article->save();
        $this->audit->record('kb', 'kb.article', $article->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($article->load('category')) + ['body' => $article->body], 'Article saved');
    }

    public function destroy(string $id): JsonResponse
    {
        $article = KbArticle::findOrFail($id);
        $article->delete();
        $this->audit->record('kb', 'kb.article', $article->id, 'DELETE');

        return ApiResponse::ok(null, 'Article deleted');
    }

    /** One vote per person; voting again changes it. */
    public function vote(Request $request, string $id): JsonResponse
    {
        $helpful = (bool) $request->validate(['helpful' => ['required', 'boolean']])['helpful'];
        $article = KbArticle::where('status', 'PUBLISHED')->findOrFail($id);
        DB::transaction(function () use ($article, $helpful, $request) {
            $vote = KbArticleVote::where('article_id', $article->id)->where('user_id', $request->user()->id)->lockForUpdate()->first();
            if ($vote?->helpful === $helpful) {
                throw new ConflictHttpException('You already voted that way.');
            }
            if ($vote) {
                $article->decrement($vote->helpful ? 'helpful_count' : 'not_helpful_count');
                $vote->update(['helpful' => $helpful]);
            } else {
                KbArticleVote::create(['article_id' => $article->id, 'user_id' => $request->user()->id, 'helpful' => $helpful]);
            }
            $article->increment($helpful ? 'helpful_count' : 'not_helpful_count');
        });

        $article->refresh();

        return ApiResponse::ok(['helpfulCount' => $article->helpful_count, 'notHelpfulCount' => $article->not_helpful_count, 'myVote' => $helpful ? 'helpful' : 'not_helpful'], 'Thanks for the feedback');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function stampPublished(KbArticle $article): void
    {
        if ($article->status === 'PUBLISHED' && $article->published_at === null) {
            $article->published_at = now();
        }
    }

    private function uniqueSlug(string $source, ?string $ignoreId = null): string
    {
        $base = Str::limit(Str::slug($source), 190, '') ?: 'article';
        $slug = $base;
        for ($i = 2; KbArticle::withTrashed()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists(); $i++) {
            $slug = "{$base}-{$i}";
        }

        return $slug;
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$req, 'string', 'min:3', 'max:200'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:190'],
            'summary' => ['nullable', 'string', 'max:300'],
            'body' => [$req, 'string', 'min:1', 'max:100000'],
            'status' => ['sometimes', 'string'],
            'categoryId' => ['nullable', 'uuid', $this->inTenant('kb_categories')],
            'tags' => ['sometimes', 'array', 'max:10'],
            'tags.*' => ['string', 'max:30'],
            'isFeatured' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function columns(array $data): array
    {
        $columns = $this->toColumns($data, [
            'title' => 'title', 'summary' => 'summary', 'body' => 'body', 'status' => 'status',
            'categoryId' => 'category_id', 'isFeatured' => 'is_featured',
        ]);
        if (isset($columns['status']) && ! in_array($columns['status'], KbArticle::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Status must be draft, published or archived.']);
        }
        if (array_key_exists('tags', $data)) {
            $columns['tags'] = array_values(array_unique(array_filter(array_map(fn ($t) => mb_strtolower(trim($t)), $data['tags']))));
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private static function present(KbArticle $a): array
    {
        return [
            'id' => $a->id,
            'title' => $a->title,
            'slug' => $a->slug,
            'summary' => $a->summary,
            'status' => strtolower($a->status),
            'categoryId' => $a->category_id,
            'categoryName' => $a->category?->name,
            'tags' => $a->tags ?? [],
            'isFeatured' => $a->is_featured,
            'views' => $a->views,
            'helpfulCount' => $a->helpful_count,
            'notHelpfulCount' => $a->not_helpful_count,
            'authorName' => $a->author_name,
            'publishedAt' => $a->published_at?->toIso8601String(),
            'updatedAt' => $a->updated_at?->toIso8601String(),
        ];
    }
}
