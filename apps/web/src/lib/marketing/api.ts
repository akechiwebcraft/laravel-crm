/**
 * SERVER-ONLY public data access for the marketing site, through the Laravel
 * API's public routes (no sign-in):
 * - plans: `GET /public/plans` (the platform's plan catalog);
 * - articles: `GET /public/kb/articles[/{slug}]`, the published help
 *   articles of the workspace Laravel's MARKETING_TENANT names;
 * - lead capture: `POST /public/leads`, a new lead (plus the message as a
 *   "Website enquiry" note) in that same workspace.
 *
 * The loaders stay TOLERANT, as before: on any failure they fall back to
 * empty/`null`/false so the site still renders its static copy, and the
 * contact form reports that it could not submit.
 */
import 'server-only';
import { laravel } from '@/server/laravel/client';
import type { Article, LeadInput, Plan } from './types';

export async function getPlans(): Promise<Plan[]> {
  try {
    return await laravel<Plan[]>('public/plans', { token: null });
  } catch {
    return [];
  }
}

export async function getArticles(): Promise<Article[]> {
  try {
    return await laravel<Article[]>('public/kb/articles', { token: null });
  } catch {
    return [];
  }
}

export async function getArticleBySlug(slug: string): Promise<Article | null> {
  try {
    return await laravel<Article>(`public/kb/articles/${encodeURIComponent(slug)}`, { token: null });
  } catch {
    return null;
  }
}

export async function createLead(input: LeadInput): Promise<boolean> {
  try {
    await laravel('public/leads', { method: 'POST', token: null, body: input });
    return true;
  } catch {
    return false;
  }
}
