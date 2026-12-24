import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { DynamicFieldSection, type DynamicFieldDefinition } from "./dynamic-field";

const DEFINITIONS: DynamicFieldDefinition[] = [
  { key: "cf_industry", label: "Industry", type: "PICKLIST_SINGLE", required: false, picklist: { values: [{ value: "saas", label: "SaaS", active: true }, { value: "retail", label: "Retail", active: true }] } },
  { key: "cf_contract_value", label: "Contract value", type: "DECIMAL", required: true, helpText: "Estimated annual contract value in cents." },
  { key: "cf_renewal_date", label: "Renewal date", type: "DATE", required: false },
  { key: "cf_vip", label: "VIP", type: "BOOLEAN", required: false },
];

function Demo() {
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  return (
    <DynamicFieldSection
      definitions={DEFINITIONS}
      values={values}
      onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
    />
  );
}

const meta = {
  title: "Patterns/DynamicField",
  component: Demo,
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LeadsCustomFields: Story = {};
