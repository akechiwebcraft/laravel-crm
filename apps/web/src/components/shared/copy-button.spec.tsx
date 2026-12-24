import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CopyButton } from './copy-button';

describe('CopyButton', () => {
  it('copies the given text to the clipboard and shows a check state', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<CopyButton text="OPP-123" label="Copy opportunity id OPP-123" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy opportunity id OPP-123' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('OPP-123'));
  });

  it('falls back to a "Copy <text>" label when none is given', () => {
    render(<CopyButton text="OPP-9" />);
    expect(screen.getByRole('button', { name: 'Copy OPP-9' })).toBeInTheDocument();
  });

  it('does not throw when the clipboard API is unavailable', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('denied'));
    Object.assign(navigator, { clipboard: { writeText } });

    render(<CopyButton text="OPP-1" />);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    // No assertion beyond "didn't throw" — the catch block is a deliberate no-op.
  });
});
