/**
 * Shared English source-of-truth for @rocketcrm/ui's own component strings
 * (doc 21). Deliberately NOT a next-intl dependency inside the package
 * itself — @rocketcrm/ui stays framework-agnostic and every existing
 * Storybook story / jest spec that renders a component with no i18n
 * provider at all keeps working unchanged. Instead, components accept
 * optional label/message props that default to these English strings; each
 * consuming app is responsible for reading its own `useTranslations('ui')`
 * catalog and passing the translated values through at the call site (the
 * same "props in, no hidden context" shape `emptyState` already used).
 *
 * Every key here also has a matching entry in
 * services/tenant-service/src/modules/translations/base-catalog.ts (the
 * `ui.*` keys) and in each app's messages/en.json under a "ui" namespace —
 * keep all three in sync when adding a new overridable string.
 */
export const uiMessages = {
  dataTable: {
    noResults: "No results",
    noResultsDescription: "There is nothing to display yet.",
    loading: "Loading…",
  },
  pagination: {
    previous: "Prev",
    next: "Next",
    rowsPerPage: "Rows per page",
    goToPage: "Go to page",
    noItems: "No items",
  },
  emptyState: {
    defaultTitle: "Nothing here yet",
    defaultDescription: "There is nothing to show right now.",
  },
  common: {
    retry: "Retry",
    close: "Close",
    cancel: "Cancel",
    save: "Save",
  },
} as const;

export type UiMessages = typeof uiMessages;
