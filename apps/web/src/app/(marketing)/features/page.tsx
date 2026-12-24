import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { Container, Button, SectionHeading } from '@/components/site/primitives';
import { FeatureGrid } from '@/components/site/feature-grid';
import { MODULES } from '@/lib/marketing/content';
import { Card } from '@/components/site/primitives';

export const metadata: Metadata = {
  title: 'Features',
  description: 'Everything AKechi CRM does — CRM, projects, billing, automation, security and AI on one platform.',
};

export default function FeaturesPage() {
  return (
    <>
      <section className="bg-spotlight">
        <Container className="flex flex-col items-center gap-5 py-20 text-center">
          <SectionHeading
            as="h1"
            eyebrow="Features"
            title="One platform for the whole customer lifecycle"
            description="From first touch to renewal — capture, deliver and bill, with security and automation throughout."
          />
          <Button href="/contact" size="lg">
            Get a demo <ArrowRight className="size-4" />
          </Button>
        </Container>
      </section>

      <Container className="py-16">
        <FeatureGrid />
      </Container>

      <section className="border-y border-[var(--color-border)] bg-[var(--color-bg-soft)]">
        <Container className="flex flex-col gap-10 py-20">
          <SectionHeading
            eyebrow="And more"
            title="Modular by design"
            description="Turn capabilities on per tenant. Pay for what you use and grow into the rest."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => (
              <Card key={m.title} className="flex flex-col gap-2">
                <span className="flex size-10 items-center justify-center rounded-lg bg-[var(--color-surface-2)] text-[var(--color-accent)]">
                  <m.icon className="size-5" />
                </span>
                <h3 className="font-semibold">{m.title}</h3>
                <p className="text-sm text-[var(--color-fg-muted)]">{m.description}</p>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      <Container className="py-20 text-center">
        <SectionHeading title="See it on your data" description="Bring a use case — we&apos;ll show you how it maps." />
        <div className="mt-8">
          <Button href="/contact" size="lg">
            Talk to us <ArrowRight className="size-4" />
          </Button>
        </div>
      </Container>
    </>
  );
}
