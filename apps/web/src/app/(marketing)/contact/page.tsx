import type { Metadata } from 'next';
import { Mail, MessageSquare, Building2 } from 'lucide-react';
import { Container, SectionHeading } from '@/components/site/primitives';
import { ContactForm } from '@/components/site/contact-form';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Request a demo or talk to our team about bringing AKechi CRM to your business.',
};

const POINTS = [
  { icon: MessageSquare, title: 'Tailored walkthrough', body: 'See the platform mapped to your actual use case.' },
  { icon: Building2, title: 'Migration help', body: 'We&apos;ll plan a smooth move from your current tools.' },
  { icon: Mail, title: 'Fast response', body: 'A real person replies within one business day.' },
];

export default function ContactPage() {
  return (
    <section className="bg-spotlight">
      <Container className="grid items-start gap-12 py-20 lg:grid-cols-2">
        <div className="flex flex-col gap-8">
          <SectionHeading
            as="h1"
            align="left"
            eyebrow="Contact"
            title="Let&apos;s get you a demo"
            description="Tell us a little about your team and what you'd like to see. We'll set up a walkthrough on your data."
          />
          <ul className="flex flex-col gap-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface-2)] text-[var(--color-brand-400)]">
                  <p.icon className="size-5" />
                </span>
                <div>
                  <h3 className="font-semibold">{p.title}</h3>
                  <p className="text-sm text-[var(--color-fg-muted)]">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <ContactForm />
      </Container>
    </section>
  );
}
