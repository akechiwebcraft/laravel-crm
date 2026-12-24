import { render, screen, fireEvent } from '@testing-library/react';
import { CommandPaletteProvider, usePalette } from './command-palette-provider';

function Consumer() {
  const { open, openPalette, closePalette } = usePalette();
  return (
    <div>
      <span data-testid="state">{open ? 'state-open' : 'state-closed'}</span>
      <button onClick={openPalette}>open</button>
      <button onClick={closePalette}>close</button>
    </div>
  );
}

describe('CommandPaletteProvider / usePalette', () => {
  it('starts closed and toggles via openPalette/closePalette', () => {
    render(
      <CommandPaletteProvider>
        <Consumer />
      </CommandPaletteProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('state-closed');

    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(screen.getByTestId('state')).toHaveTextContent('state-open');

    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(screen.getByTestId('state')).toHaveTextContent('state-closed');
  });

  it('opens on Ctrl+K / Cmd+K (wired by @rocketcrm/ui useCommandPalette)', () => {
    render(
      <CommandPaletteProvider>
        <Consumer />
      </CommandPaletteProvider>,
    );
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.getByTestId('state')).toHaveTextContent('state-open');
  });

  it('throws when usePalette is called outside a <CommandPaletteProvider>', () => {
    const Bare = () => {
      usePalette();
      return null;
    };
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow('usePalette must be used within a <CommandPaletteProvider>');
    spy.mockRestore();
  });
});
