import { render, screen, fireEvent, waitFor, act, configure } from '@testing-library/react';
import { StickyBoard } from './sticky-board';
import type { Note } from '@rocketcrm/sdk';

// Raised from the 1000ms default: this file's `waitFor`s have been observed
// to flake under a full, fully-parallel `nx test` run (CPU contention across
// dozens of concurrent jest workers) while passing reliably in isolation —
// confirmed by re-running this file alone (8/8) immediately after a
// full-suite run where it timed out. The underlying reorder/persist logic
// isn't in question (this suite exists specifically to pin it down after a
// real bug was found here — see sticky-board.tsx's header comment); this
// just gives real-timer assertions more headroom under load rather than
// tightening what they check.
configure({ asyncUtilTimeout: 5000 });
// A couple of tests below issue two sequential `waitFor`s — give jest's own
// per-test timeout enough headroom that raising asyncUtilTimeout above can't
// itself trip a *different* timeout (jest's default is 5000ms).
jest.setTimeout(15000);

const refresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const post = jest.fn();
const patch = jest.fn();
const del = jest.fn();
jest.mock('@/lib/api-client', () => {
  const actual = jest.requireActual('@/lib/api-client');
  return {
    ...actual,
    api: {
      post: (...args: unknown[]) => post(...args),
      patch: (...args: unknown[]) => patch(...args),
      del: (...args: unknown[]) => del(...args),
    },
  };
});

// AccessibleBoard's real implementation drives dnd-kit pointer/keyboard
// sensors, which isn't worth re-simulating here — this test suite is about
// StickyBoard's own reorder/persist logic (moveNote/persistOrder), not
// dnd-kit. The stub renders items in the given order and exposes a `move`
// trigger per item that calls the real `onMove(itemId, column, toIndex)`
// contract, same as a real drag-drop would.
jest.mock('@rocketcrm/ui', () => {
  const actual = jest.requireActual('@rocketcrm/ui');
  return {
    ...actual,
    AccessibleBoard: ({ itemsByColumn, renderCard, onMove }: any) => (
      <div data-testid="board">
        {itemsByColumn.notes.map((item: any, i: number) => (
          <div key={item.id}>
            {renderCard(item, {})}
            <button onClick={() => onMove(item.id, 'notes', i === 0 ? 1 : 0)}>
              move-{item.id}
            </button>
          </div>
        ))}
      </div>
    ),
  };
});

function note(overrides: Partial<Note>): Note {
  return {
    id: 'n',
    text: '',
    color: 'amber',
    category: 'General',
    status: 'Not Started',
    archived: false,
    order: 0,
    updatedAt: '2026-09-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('<StickyBoard />', () => {
  beforeEach(() => {
    post.mockReset();
    patch.mockReset();
    del.mockReset();
    refresh.mockReset();
  });

  it('does not touch localStorage at all (no legacy migration in apps/web — see file header comment)', () => {
    const getItemSpy = jest.spyOn(Storage.prototype, 'getItem');
    render(<StickyBoard notes={[note({ id: 'a', text: 'Note A' })]} />);
    expect(getItemSpy).not.toHaveBeenCalled();
    getItemSpy.mockRestore();
  });

  it('reordering updates the visible order immediately (regression test for the source-app bug where the array was spliced but each note\'s `order` field was never updated, so the sort-by-order below silently discarded the drag)', async () => {
    const notes = [
      note({ id: 'a', text: 'Note A', order: 0 }),
      note({ id: 'b', text: 'Note B', order: 1 }),
      note({ id: 'c', text: 'Note C', order: 2 }),
    ];
    render(<StickyBoard notes={notes} />);

    expect(screen.getAllByRole('textbox').map((el) => (el as HTMLTextAreaElement).value)).toEqual([
      'Note A',
      'Note B',
      'Note C',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'move-a' }));

    await waitFor(() =>
      expect(screen.getAllByRole('textbox').map((el) => (el as HTMLTextAreaElement).value)).toEqual([
        'Note B',
        'Note A',
        'Note C',
      ]),
    );
  });

  it('persists only the notes whose order field actually changed', async () => {
    patch.mockResolvedValue({});
    const notes = [
      note({ id: 'a', text: 'Note A', order: 0 }),
      note({ id: 'b', text: 'Note B', order: 1 }),
      note({ id: 'c', text: 'Note C', order: 2 }),
    ];
    render(<StickyBoard notes={notes} />);

    fireEvent.click(screen.getByRole('button', { name: 'move-a' }));

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch).toHaveBeenCalledWith('/notes/b', { order: 0 });
    expect(patch).toHaveBeenCalledWith('/notes/a', { order: 1 });
    expect(patch).not.toHaveBeenCalledWith('/notes/c', expect.anything());
  });

  it('adding a note shows it first and re-numbers every note so the persisted order matches', async () => {
    patch.mockResolvedValue({});
    post.mockResolvedValue({ data: note({ id: 'new', text: '', order: 1 }) });
    render(<StickyBoard notes={[note({ id: 'a', text: 'Note A', order: 0 })]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Notes' }));

    await waitFor(() =>
      expect(screen.getAllByRole('textbox').map((el) => (el as HTMLTextAreaElement).value)).toEqual([
        '',
        'Note A',
      ]),
    );
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/notes/new', { order: 0 }));
    expect(patch).toHaveBeenCalledWith('/notes/a', { order: 1 });
  });

  it('deleting a note removes it and calls the real delete route', async () => {
    del.mockResolvedValue({});
    render(<StickyBoard notes={[note({ id: 'a', text: 'Note A' })]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('/notes/a'));
    expect(screen.queryByDisplayValue('Note A')).not.toBeInTheDocument();
  });

  it('rolls back a delete on failure and surfaces an error', async () => {
    del.mockRejectedValue(new Error('network'));
    render(<StickyBoard notes={[note({ id: 'a', text: 'Note A' })]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));

    expect(await screen.findByDisplayValue('Note A')).toBeInTheDocument();
    expect(screen.getByText('Could not delete the note')).toBeInTheDocument();
  });

  it('debounces text edits into a single PATCH after 400ms', () => {
    jest.useFakeTimers();
    patch.mockResolvedValue({});
    render(<StickyBoard notes={[note({ id: 'a', text: 'Hello' })]} />);

    const textarea = screen.getByDisplayValue('Hello');
    fireEvent.change(textarea, { target: { value: 'Hello w' } });
    fireEvent.change(textarea, { target: { value: 'Hello world' } });

    expect(patch).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith('/notes/a', { text: 'Hello world' });
    jest.useRealTimers();
  });

  it('shows the empty state and a New note action when the board is empty', () => {
    render(<StickyBoard notes={[]} />);
    expect(screen.getByText('No Data Found')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New note/ })).toBeInTheDocument();
  });
});
