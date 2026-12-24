import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";

const meta = {
  title: "Components/Accordion",
  component: Accordion,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Accordion>;
export default meta;
// Showcase stories drive props via `render`; not binding required args.
type Story = StoryObj;

export const Single: Story = {
  render: () => (
    <Accordion
      type="single"
      collapsible
      defaultValue="billing"
      className="w-[480px]"
    >
      <AccordionItem value="billing">
        <AccordionTrigger>How does billing work?</AccordionTrigger>
        <AccordionContent>
          AKechi CRM bills per seat, per month. You can upgrade, downgrade or add
          seats at any time and changes are prorated.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="export">
        <AccordionTrigger>Can I export my contacts?</AccordionTrigger>
        <AccordionContent>
          Yes — every contact list and deal pipeline can be exported to CSV from
          the actions menu.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="sso">
        <AccordionTrigger>Do you support SSO?</AccordionTrigger>
        <AccordionContent>
          SAML and OIDC single sign-on are available on the Enterprise plan.
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
};

export const Multiple: Story = {
  render: () => (
    <Accordion
      type="multiple"
      defaultValue={["details", "owner"]}
      className="w-[480px]"
    >
      <AccordionItem value="details">
        <AccordionTrigger>Deal details</AccordionTrigger>
        <AccordionContent>
          Acme Corp — Enterprise plan, 250 seats, closing this quarter.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="owner">
        <AccordionTrigger>Owner & team</AccordionTrigger>
        <AccordionContent>
          Owned by Jordan Lee, with support from the West Coast pod.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="history">
        <AccordionTrigger>Stage history</AccordionTrigger>
        <AccordionContent>
          Lead → Qualified → Proposal → Negotiation.
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
};
