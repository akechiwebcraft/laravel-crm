import type { Metadata } from 'next';
import { ArrowRight, Check } from 'lucide-react';
import { Container, Button, SectionHeading, Card } from '@/components/site/primitives';
import { getPlans } from '@/lib/marketing/api';
import { formatPrice, intervalSuffix } from '@/lib/marketing/format';
import type { Plan } from '@/lib/marketing/types';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Simple, transparent pricing for teams of every size. Start free, upgrade when you grow.',
};

// Revalidate the (live) plan catalogue periodically.
export const revalidate = 60;

// Shown only if the billing service has no public plans available at build/request time.
const FALLBACK_PLANS: Plan[] = [
  { id: 'f1', code: 'starter', name: 'Starter', description: 'For small teams getting started.', tier: 'STARTER', interval: 'MONTH', priceCents: 2900, currency: 'USD', features: ['Up to 5 users', 'Core CRM', 'Email support'], seats: 5, trialDays: 14, isPublic: true, status: 'ACTIVE', sortOrder: 10 },
  { id: 'f2', code: 'pro', name: 'Pro', description: 'For growing businesses that need more.', tier: 'PRO', interval: 'MONTH', priceCents: 9900, currency: 'USD', features: ['Up to 50 users', 'Projects & WBS', 'Priority support', 'Analytics'], seats: 50, trialDays: 14, isPublic: true, status: 'ACTIVE', sortOrder: 20 },
  { id: 'f3', code: 'enterprise', name: 'Enterprise', description: 'Custom scale, SSO and a dedicated CSM.', tier: 'ENTERPRISE', interval: 'YEAR', priceCents: 1_200_000, currency: 'USD', features: ['Unlimited users', 'SSO/SAML', 'Dedicated CSM', 'SLA', 'Audit & compliance'], seats: null, trialDays: 0, isPublic: true, status: 'ACTIVE', sortOrder: 30 },
];

function isFeatured(plan: Plan): boolean {
  return plan.tier?.toUpperCase() === 'PRO';
}

export default async function PricingPage() {
  const live = await getPlans();
  const plans = live.length > 0 ? live : FALLBACK_PLANS;

  return (
    <>
      <section className="bg-spotlight">
        <Container className="flex flex-col items-center gap-5 py-20 text-center">
          <SectionHeading
            as="h1"
            eyebrow="Pricing"
            title="Simple pricing that scales with you"
            description="Start free for 14 days. Upgrade when you grow. No hidden fees, cancel anytime."
          />
        </Container>
      </section>

      <Container className="grid items-stretch gap-5 pb-8 md:grid-cols-3">
        {plans.map((plan) => {
          const featured = isFeatured(plan);
          return (
            <Card
              key={plan.id}
              className={`relative flex flex-col gap-5 ${featured ? 'border-[var(--color-brand)] shadow-[var(--shadow-glow)]' : ''}`}
            >
              {featured && (
                <span className="absolute -top-3 left-6 rounded-full bg-[var(--color-brand)] px-3 py-0.5 text-xs font-semibold text-white">
                  Most popular
                </span>
              )}
              <div className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold">{plan.name}</h3>
                <p className="text-sm text-[var(--color-fg-muted)]">{plan.description}</p>
              </div>
              <div className="flex items-end gap-1">
                <span className="text-4xl font-semibold">{formatPrice(plan.priceCents, plan.currency)}</span>
                <span className="pb-1 text-sm text-[var(--color-fg-subtle)]">{intervalSuffix(plan.interval)}</span>
              </div>
              <Button href="/contact" variant={featured ? 'primary' : 'secondary'}>
                {plan.trialDays > 0 ? `Start ${plan.trialDays}-day trial` : 'Contact sales'}
              </Button>
              <ul className="flex flex-col gap-2.5 text-sm">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-[var(--color-fg-muted)]">
                    <Check className="mt-0.5 size-4 shrink-0 text-[var(--color-brand-400)]" />
                    {feat}
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </Container>

      <Container className="pb-20 text-center text-sm text-[var(--color-fg-subtle)]">
        Need something custom?{' '}
        <a href="/contact" className="inline-flex items-center gap-1 text-[var(--color-brand-400)] hover:underline">
          Talk to sales <ArrowRight className="size-3.5" />
        </a>
      </Container>
    </>
  );
}
