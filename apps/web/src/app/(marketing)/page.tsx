import { ArrowRight, Check, Star } from 'lucide-react';
import { Container, Button, Eyebrow, SectionHeading, Card } from '@/components/site/primitives';
import { FeatureGrid } from '@/components/site/feature-grid';
import { MODULES, STATS } from '@/lib/marketing/content';

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="bg-spotlight">
        <Container className="flex flex-col items-center gap-7 py-24 text-center sm:py-32">
          <Eyebrow>
            <Star className="size-3.5 text-[var(--color-brand-400)]" />
            One platform for the whole customer lifecycle
          </Eyebrow>
          <h1 className="max-w-3xl text-balance text-5xl font-semibold tracking-tight sm:text-6xl">
            The modern <span className="text-gradient">multi-tenant CRM</span> for teams that move fast
          </h1>
          <p className="max-w-2xl text-pretty text-lg text-[var(--color-fg-muted)]">
            Leads, projects, billing, support and AI — on one secure, modular stack. Spin up a workspace,
            invite your team and ship customer value in minutes, not months.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button href="/contact" size="lg">
              Get a demo <ArrowRight className="size-4" />
            </Button>
            <Button href="/pricing" variant="secondary" size="lg">
              See pricing
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-[var(--color-fg-subtle)]">
            <span className="inline-flex items-center gap-1.5"><Check className="size-4 text-[var(--color-brand-400)]" /> 14-day free trial</span>
            <span className="inline-flex items-center gap-1.5"><Check className="size-4 text-[var(--color-brand-400)]" /> No credit card required</span>
            <span className="inline-flex items-center gap-1.5"><Check className="size-4 text-[var(--color-brand-400)]" /> Cancel anytime</span>
          </div>
        </Container>
      </section>

      {/* Stats */}
      <Container className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map((s) => (
          <Card key={s.label} className="text-center">
            <div className="text-3xl font-semibold text-gradient">{s.value}</div>
            <div className="mt-1 text-sm text-[var(--color-fg-muted)]">{s.label}</div>
          </Card>
        ))}
      </Container>

      {/* Features */}
      <Container className="flex flex-col gap-12 py-24">
        <SectionHeading
          eyebrow="Everything you need"
          title="A complete platform, not another point tool"
          description="AKechi CRM brings the customer-facing side of your business onto one stack — so your data, permissions and workflows finally live together."
        />
        <FeatureGrid />
      </Container>

      {/* Platform band */}
      <section className="border-y border-[var(--color-border)] bg-[var(--color-bg-soft)]">
        <Container className="grid items-center gap-12 py-20 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <SectionHeading
              align="left"
              eyebrow="Built for scale"
              title="Microservices under the hood, simplicity on top"
              description="Every module is its own independently-deployable service behind a single API gateway. Multi-tenant from day one, with RBAC, audit and feature flags baked in."
            />
            <div className="flex flex-wrap gap-3">
              <Button href="/features" variant="secondary">
                Explore features
              </Button>
              <Button href="/about" variant="ghost">
                Why we built it <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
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

      {/* CTA */}
      <Container className="py-24">
        <div className="bg-spotlight relative overflow-hidden rounded-2xl border-hairline bg-[var(--color-surface)] px-8 py-16 text-center">
          <h2 className="mx-auto max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Ready to bring it all together?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[var(--color-fg-muted)]">
            Start a free trial or talk to us about migrating your team. We&apos;ll have you up and running fast.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button href="/contact" size="lg">
              Request a demo <ArrowRight className="size-4" />
            </Button>
            <Button href="/pricing" variant="secondary" size="lg">
              View plans
            </Button>
          </div>
        </div>
      </Container>
    </>
  );
}
