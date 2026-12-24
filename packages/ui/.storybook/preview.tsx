import * as React from "react";
import type { Preview } from "@storybook/react-vite";
import { withThemeByClassName } from "@storybook/addon-themes";

import "../src/styles/globals.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: { color: /(background|color)$/i, date: /Date$/i },
      expanded: true,
    },
    options: {
      storySort: {
        order: [
          "Design System",
          ["Introduction", "Colors", "Typography", "Spacing", "Icons"],
          "Components",
          "Patterns",
          "*",
        ],
      },
    },
    backgrounds: { disable: true },
    a11y: { test: "error" },
    layout: "centered",
  },
  decorators: [
    withThemeByClassName({
      themes: { light: "light", dark: "dark" },
      defaultTheme: "light",
    }),
    (Story) => (
      <div className="text-foreground antialiased">
        <Story />
      </div>
    ),
  ],
};

export default preview;
