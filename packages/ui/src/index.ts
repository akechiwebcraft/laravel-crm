/**
 * @rocketcrm/ui — AKechi CRM Enterprise Design System
 *
 * Public entry point. Import the stylesheet once in your app root:
 *   import "@rocketcrm/ui/styles.css";
 * Then consume components:
 *   import { Button, Card, DataTable, ThemeProvider } from "@rocketcrm/ui";
 */

/* ── Foundation ─────────────────────────────────────────────────────────── */
export { cn } from "./lib/utils";
export {
  ThemeProvider,
  useTheme,
  type ThemeProviderProps,
} from "./lib/theme-provider";
export { ThemeToggle, type ThemeToggleProps } from "./lib/theme-toggle";
export * as tokens from "./tokens";

/* ── Primitives & forms ─────────────────────────────────────────────────── */
export * from "./components/ui/button";
export * from "./components/ui/input";
export * from "./components/ui/textarea";
export * from "./components/ui/label";
export * from "./components/ui/checkbox";
export * from "./components/ui/radio-group";
export * from "./components/ui/switch";
export * from "./components/ui/slider";
export * from "./components/ui/select";
export * from "./components/ui/separator";
export * from "./components/ui/tooltip";
export * from "./components/ui/badge";
export * from "./components/ui/chip";
export * from "./components/ui/avatar";
export * from "./components/ui/card";
export * from "./components/ui/skeleton";
export * from "./components/ui/spinner";

/* ── Overlays & feedback ────────────────────────────────────────────────── */
export * from "./components/ui/dialog";
export * from "./components/ui/sheet";
export * from "./components/ui/popover";
export * from "./components/ui/dropdown-menu";
export * from "./components/ui/command";
export * from "./components/ui/alert";
export * from "./components/ui/sonner";
export * from "./components/patterns/combobox";
export * from "./components/patterns/command-palette";

/* ── Navigation & layout ────────────────────────────────────────────────── */
export * from "./components/ui/tabs";
export * from "./components/ui/accordion";
export * from "./components/ui/breadcrumb";
export * from "./components/ui/scroll-area";
export * from "./components/patterns/page-header";
export * from "./components/patterns/page-container";
export * from "./components/patterns/section";
export * from "./components/patterns/grid";
export * from "./components/patterns/empty-state";
export * from "./components/patterns/onboarding-checklist";
export * from "./components/patterns/session-expiry-watcher";

/* ── Data & visualization ───────────────────────────────────────────────── */
export * from "./components/ui/table";
export * from "./components/ui/calendar";
// NOT re-exported here: "./chart" (recharts) is a subpath export instead —
// import from "@rocketcrm/ui/chart". Every page importing anything from this
// barrel was pulling recharts into a shared chunk regardless of whether it
// rendered a chart (found via the bundle-budget gate failing on chart-free
// routes like /login); this keeps chart consumers opt-in at the module-graph
// level so unrelated pages never reach recharts at all.
export * from "./components/patterns/data-table";
export * from "./components/patterns/bulk-action-bar";
export * from "./components/patterns/use-bulk-actions";
export * from "./components/patterns/import-wizard";
export * from "./components/patterns/saved-view-switcher";
export * from "./components/patterns/filter-builder";
export * from "./components/patterns/list-pager";
export * from "./components/patterns/virtual-list";
export * from "./components/patterns/density-toggle";
export * from "./components/patterns/date-picker";
export * from "./components/patterns/timeline";
export * from "./components/patterns/kanban";
export * from "./components/patterns/accessible-board";
export * from "./components/patterns/permission-gate";
export * from "./components/patterns/flags-provider";
export * from "./components/patterns/underline-tabs";
export * from "./components/patterns/segmented-tabs";

/* ── Files & storage (doc 19) ───────────────────────────────────────────── */
export * from "./components/patterns/file-upload";
export * from "./components/patterns/attachment-list";

/* ── Collaboration (doc 20) ─────────────────────────────────────────────── */
// NOT re-exported here: "./rich-text-editor" (tiptap/ProseMirror) is a
// subpath export instead — import from "@rocketcrm/ui/rich-text-editor".
// Same bundle-isolation reasoning as the chart subpath above.
export * from "./components/patterns/mention-input";
export * from "./components/patterns/dynamic-field";
export * from "./components/patterns/user-avatar-picker";
export * from "./components/patterns/diff-viewer";

/* ── i18n (doc 21) ──────────────────────────────────────────────────────── */
export * from "./i18n/messages";
export * from "./components/patterns/locale-switcher";

/* ── HRMS (doc 29) — Org chart & tree picker ────────────────────────────── */
export * from "./components/patterns/org-chart";
