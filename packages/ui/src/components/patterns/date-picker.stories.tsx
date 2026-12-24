import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { DateRange } from "react-day-picker";

import { DatePicker, DateRangePicker } from "./date-picker";

const meta = {
  title: "Patterns/DatePicker",
  component: DatePicker,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof DatePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SingleDate: Story = {
  render: () => {
    const [date, setDate] = React.useState<Date | undefined>();
    return (
      <DatePicker
        value={date}
        onValueChange={setDate}
        placeholder="Select close date"
      />
    );
  },
};

export const Uncontrolled: Story = {
  render: () => <DatePicker defaultValue={new Date()} />,
};

export const Disabled: Story = {
  render: () => <DatePicker disabled placeholder="Unavailable" />,
};

export const Range: Story = {
  render: () => {
    const [range, setRange] = React.useState<DateRange | undefined>();
    return (
      <DateRangePicker
        value={range}
        onValueChange={setRange}
        placeholder="Select reporting period"
      />
    );
  },
};
