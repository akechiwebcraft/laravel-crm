import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DensityToggle } from './density-toggle';

describe('DensityToggle', () => {
  it('marks the current value as pressed', () => {
    render(<DensityToggle value="compact" onChange={jest.fn()} />);
    expect(screen.getByRole('button', { name: /compact/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /comfortable/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('calls onChange with the clicked option', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<DensityToggle value="comfortable" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /compact/i }));
    expect(onChange).toHaveBeenCalledWith('compact');
  });

  it('is grouped under a labeled group for assistive tech', () => {
    render(<DensityToggle value="comfortable" onChange={jest.fn()} />);
    expect(screen.getByRole('group', { name: 'Table density' })).toBeInTheDocument();
  });
});
