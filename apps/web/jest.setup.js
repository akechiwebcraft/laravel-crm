require('@testing-library/jest-dom');

// jsdom implements neither ResizeObserver nor pointer-capture/scrollIntoView —
// Radix primitives that position floating content (Popover, Select, …) call
// these unconditionally once their content mounts. First needed by
// notification-bell.spec.tsx (a Popover opened in a test), but scoped
// globally since any future spec rendering an open Popover/Select/Tooltip
// would hit the identical "ResizeObserver is not defined" failure.
if (typeof window !== 'undefined') {
  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!window.HTMLElement.prototype.hasPointerCapture) {
    window.HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!window.HTMLElement.prototype.scrollIntoView) {
    window.HTMLElement.prototype.scrollIntoView = () => {};
  }
}
