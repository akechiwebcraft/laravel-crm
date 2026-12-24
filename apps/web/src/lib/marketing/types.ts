/** Minimal local types for the public data the marketing site renders. */

export interface Plan {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  tier: string;
  interval: string;
  priceCents: number;
  currency: string;
  features: string[];
  seats?: number | null;
  trialDays: number;
  isPublic: boolean;
  status: string;
  sortOrder: number;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  summary?: string | null;
  body: string;
  status: string;
  category?: { name: string; slug: string } | null;
  tags?: string[];
  authorName?: string | null;
  publishedAt?: string | null;
  updatedAt?: string;
}

export interface LeadInput {
  name: string;
  email: string;
  company?: string;
  phone?: string;
  message?: string;
}
