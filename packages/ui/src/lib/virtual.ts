/**
 * Pure windowing math for fixed-height list/table virtualization (doc 12,
 * graduated from the portal/admin-duplicated `Step 28` implementation into
 * `@rocketcrm/ui` so there's one copy). Given the scroll offset and viewport
 * height, returns which rows to render plus the spacer heights above/below.
 * Client-safe and unit-tested; `VirtualList` is the React wrapper around this.
 */
export interface VirtualWindow {
  /** First row index to render (inclusive). */
  start: number;
  /** Last row index to render (exclusive). */
  end: number;
  /** Pixel spacer before the first rendered row. */
  paddingTop: number;
  /** Pixel spacer after the last rendered row. */
  paddingBottom: number;
}

export function computeWindow(
  scrollTop: number,
  rowHeight: number,
  viewportHeight: number,
  count: number,
  overscan = 4,
): VirtualWindow {
  if (count <= 0 || rowHeight <= 0) {
    return { start: 0, end: 0, paddingTop: 0, paddingBottom: 0 };
  }
  const first = Math.floor(scrollTop / rowHeight);
  const visible = Math.ceil(viewportHeight / rowHeight);
  const start = Math.max(0, first - overscan);
  const end = Math.min(count, first + visible + overscan);
  return {
    start,
    end,
    paddingTop: start * rowHeight,
    paddingBottom: Math.max(0, (count - end) * rowHeight),
  };
}
