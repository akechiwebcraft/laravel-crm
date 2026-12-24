import { computeWindow } from './virtual';

describe('computeWindow', () => {
  it('returns an empty window for zero items', () => {
    expect(computeWindow(0, 40, 200, 0)).toEqual({ start: 0, end: 0, paddingTop: 0, paddingBottom: 0 });
  });

  it('returns an empty window for a non-positive rowHeight', () => {
    expect(computeWindow(0, 0, 200, 100)).toEqual({ start: 0, end: 0, paddingTop: 0, paddingBottom: 0 });
  });

  it('computes the visible window at the top of the list with no overscan', () => {
    // 200px viewport / 40px rows = 5 visible rows.
    expect(computeWindow(0, 40, 200, 1000, 0)).toEqual({ start: 0, end: 5, paddingTop: 0, paddingBottom: 39800 });
  });

  it('applies overscan symmetrically, clamped at the start', () => {
    expect(computeWindow(0, 40, 200, 1000, 4)).toEqual({ start: 0, end: 9, paddingTop: 0, paddingBottom: 39640 });
  });

  it('shifts the window as scrollTop increases', () => {
    // scrollTop 4000 -> first visible row = 100.
    const win = computeWindow(4000, 40, 200, 1000, 0);
    expect(win.start).toBe(100);
    expect(win.end).toBe(105);
    expect(win.paddingTop).toBe(4000);
  });

  it('clamps the end to the item count at the very bottom of the list', () => {
    // scrollTop at the maximum scroll offset (40000px total - 200px viewport).
    const win = computeWindow(39800, 40, 200, 1000, 4);
    expect(win.end).toBe(1000);
    expect(win.paddingBottom).toBe(0);
  });
});
