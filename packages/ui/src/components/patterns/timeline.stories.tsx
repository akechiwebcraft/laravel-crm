import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckCircle2, Mail, Phone, TriangleAlert, UserPlus } from "lucide-react";

import {
  Timeline,
  TimelineConnector,
  TimelineContent,
  TimelineDot,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
} from "./timeline";

const meta = {
  title: "Patterns/Timeline",
  component: Timeline,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Timeline>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ActivityFeed: Story = {
  render: () => (
    <Timeline className="max-w-md">
      <TimelineItem>
        <TimelineMarker>
          <TimelineDot variant="success">
            <CheckCircle2 />
          </TimelineDot>
          <TimelineConnector />
        </TimelineMarker>
        <TimelineContent>
          <p className="text-sm font-medium">Deal moved to Closed Won</p>
          <p className="text-sm text-muted-foreground">
            Acme Corp — Enterprise · $48,000
          </p>
          <TimelineTime dateTime="2026-06-26T09:12">Today, 9:12 AM</TimelineTime>
        </TimelineContent>
      </TimelineItem>

      <TimelineItem>
        <TimelineMarker>
          <TimelineDot variant="info">
            <Mail />
          </TimelineDot>
          <TimelineConnector />
        </TimelineMarker>
        <TimelineContent>
          <p className="text-sm font-medium">Proposal email sent</p>
          <p className="text-sm text-muted-foreground">to maya@acme.example</p>
          <TimelineTime dateTime="2026-06-25T16:40">Yesterday, 4:40 PM</TimelineTime>
        </TimelineContent>
      </TimelineItem>

      <TimelineItem>
        <TimelineMarker>
          <TimelineDot variant="warning">
            <TriangleAlert />
          </TimelineDot>
          <TimelineConnector />
        </TimelineMarker>
        <TimelineContent>
          <p className="text-sm font-medium">Renewal at risk</p>
          <p className="text-sm text-muted-foreground">No activity in 21 days</p>
          <TimelineTime dateTime="2026-06-24T11:05">Jun 24, 11:05 AM</TimelineTime>
        </TimelineContent>
      </TimelineItem>

      <TimelineItem>
        <TimelineMarker>
          <TimelineDot variant="default">
            <Phone />
          </TimelineDot>
          <TimelineConnector />
        </TimelineMarker>
        <TimelineContent>
          <p className="text-sm font-medium">Discovery call logged</p>
          <p className="text-sm text-muted-foreground">30 min · Liam Petrov</p>
          <TimelineTime dateTime="2026-06-23T14:00">Jun 23, 2:00 PM</TimelineTime>
        </TimelineContent>
      </TimelineItem>

      <TimelineItem>
        <TimelineMarker>
          <TimelineDot variant="info">
            <UserPlus />
          </TimelineDot>
          <TimelineConnector />
        </TimelineMarker>
        <TimelineContent>
          <p className="text-sm font-medium">Contact created</p>
          <p className="text-sm text-muted-foreground">Aria Tanaka · Soylent</p>
          <TimelineTime dateTime="2026-06-22T08:30">Jun 22, 8:30 AM</TimelineTime>
        </TimelineContent>
      </TimelineItem>
    </Timeline>
  ),
};
