/**
 * The marketing loaders read the Laravel API's public routes. The two
 * properties worth protecting:
 *
 *   1. Every loader is tolerant. A backend hiccup must degrade the pricing
 *      page to its static copy, not fail the build or throw in a server
 *      component.
 *   2. The lead path must not lose anything the prospect typed, and must go
 *      out without anyone's session token (it is a public form).
 *
 * Laravel writes the lead and its enquiry note in one transaction, so "lead
 * saved, note lost" cannot happen there.
 */
import { createLead, getArticleBySlug, getArticles, getPlans } from './api';

jest.mock('server-only', () => ({}));

const laravel = jest.fn();
jest.mock('@/server/laravel/client', () => ({
  laravel: (...args: unknown[]) => laravel(...args),
}));

beforeEach(() => laravel.mockReset());

describe('getPlans', () => {
  it('returns the public plan catalog Laravel sends, unauthenticated', async () => {
    const plans = [{ id: 'p1', code: 'pro', name: 'Pro', sortOrder: 1 }];
    laravel.mockResolvedValue(plans);
    await expect(getPlans()).resolves.toEqual(plans);
    expect(laravel).toHaveBeenCalledWith('public/plans', { token: null });
  });

  it('degrades to no plans when the backend fails', async () => {
    laravel.mockRejectedValue(new Error('down'));
    await expect(getPlans()).resolves.toEqual([]);
  });
});

describe('getArticles', () => {
  it('returns the published articles, unauthenticated', async () => {
    const articles = [{ id: 'a1', slug: 'hello', title: 'Hello' }];
    laravel.mockResolvedValue(articles);
    await expect(getArticles()).resolves.toEqual(articles);
    expect(laravel).toHaveBeenCalledWith('public/kb/articles', { token: null });
  });

  it('degrades to an empty feed when the backend fails', async () => {
    laravel.mockRejectedValue(new Error('down'));
    await expect(getArticles()).resolves.toEqual([]);
  });
});

describe('getArticleBySlug', () => {
  it('looks the slug up directly, URL-encoded', async () => {
    laravel.mockResolvedValue({ id: 'a1', slug: 'a b' });
    await expect(getArticleBySlug('a b')).resolves.toEqual({ id: 'a1', slug: 'a b' });
    expect(laravel).toHaveBeenCalledWith('public/kb/articles/a%20b', { token: null });
  });

  it('returns null for an unknown slug (404) or a failing backend', async () => {
    laravel.mockRejectedValue(new Error('Article not found'));
    await expect(getArticleBySlug('missing')).resolves.toBeNull();
  });
});

describe('createLead', () => {
  const input = { name: 'Ada', email: 'ada@example.com', company: 'AE', message: 'Need 500 seats.' };

  it('posts everything the prospect typed to the public lead route, without a token', async () => {
    laravel.mockResolvedValue({ id: 'l1' });
    await expect(createLead(input)).resolves.toBe(true);
    expect(laravel).toHaveBeenCalledWith('public/leads', { method: 'POST', token: null, body: input });
  });

  it('reports failure (so the form says to try again) when the backend refuses', async () => {
    laravel.mockRejectedValue(new Error('The contact form is not set up on this server.'));
    await expect(createLead(input)).resolves.toBe(false);
  });
});
