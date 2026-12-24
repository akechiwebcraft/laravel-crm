import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { Container, Button, SectionHeading, Card } from '@/components/site/primitives';
import { STATS } from '@/lib/marketing/content';

export const metadata: Metadata = {
  title: 'About',
  description: 'Why we built AKechi CRM — a modern, multi-tenant platform for the whole customer lifecycle.',
};

const VALUES = [
  { title: 'One source of truth', body: 'Customer data, work and money belong together. We refuse to scatter them across disconnected tools.' },
  { title: 'Secure by default', body: 'Multi-tenant isolation, least-privilege RBAC and a complete audit trail are foundations, not add-ons.' },
  { title: 'Open and modular', body: 'A clean API, event-driven services and feature flags mean you adopt what you need and extend the rest.' },
];

export default function AboutPage() {
  return (
    <>
      <section className="bg-spotlight">
        <Container className="flex flex-col items-center gap-5 py-20 text-center">
          <SectionHeading
            as="h1"
            eyebrow="About us"
            title="We built the CRM platform we always wanted"
            description="AKechi CRM unifies the customer-facing side of a business — sales, delivery, billing and support — on one modern, multi-tenant stack."
          />
        </Container>
      </section>

      <Container className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map((s) => (
          <Card key={s.label} className="text-center">
            <div className="text-3xl font-semibold text-gradient">{s.value}</div>
            <div className="mt-1 text-sm text-[var(--color-fg-muted)]">{s.label}</div>
          </Card>
        ))}
      </Container>

      <Container className="flex flex-col gap-10 py-20">
        <SectionHeading eyebrow="What we believe" title="Principles that shape the product" />
        <div className="grid gap-4 md:grid-cols-3">
          {VALUES.map((v) => (
            <Card key={v.title} className="flex flex-col gap-2">
              <h3 className="text-lg font-semibold">{v.title}</h3>
              <p className="text-sm text-[var(--color-fg-muted)]">{v.body}</p>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="py-12 text-center">
        <Button href="/contact" size="lg">
          Work with us <ArrowRight className="size-4" />
        </Button>
      </Container>
    </>
  );
}
