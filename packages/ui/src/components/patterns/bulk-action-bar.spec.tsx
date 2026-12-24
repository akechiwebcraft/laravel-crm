import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BulkActionBar, type BulkAction } from './bulk-action-bar';

const actions: BulkAction[] = [
  { key: 'assign', label: 'Assign owner', permission: 'crm.lead.update', onSelect: jest.fn() },
  { key: 'delete', label: 'Delete', permission: 'crm.lead.delete', destructive: true, onSelect: jest.fn() },
];

describe('BulkActionBar', () => {
  it('renders nothing when nothing is selected', () => {
    const { container } = render(
      <BulkActionBar selectedCount={0} actions={actions} onClear={jest.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the selected count and all actions when no gate is provided', () => {
    render(<BulkActionBar selectedCount={3} actions={actions} onClear={jest.fn()} />);
    expect(screen.getByText('3 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign owner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('hides actions the caller cannot perform', () => {
    render(
      <BulkActionBar
        selectedCount={3}
        actions={actions}
        onClear={jest.fn()}
        can={(p) => p !== 'crm.lead.delete'}
      />,
    );
    expect(screen.getByRole('button', { name: 'Assign owner' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('offers select-all-matching when more rows match than are selected', async () => {
    const user = userEvent.setup();
    const onSelectAllMatching = jest.fn();
    render(
      <BulkActionBar
        selectedCount={20}
        totalMatching={3000}
        actions={actions}
        onClear={jest.fn()}
        onSelectAllMatching={onSelectAllMatching}
      />,
    );
    const link = screen.getByRole('button', { name: /select all 3000 matching/i });
    await user.click(link);
    expect(onSelectAllMatching).toHaveBeenCalled();
  });

  it('shows "All N selected" and hides the affordance once all matching selected', () => {
    render(
      <BulkActionBar
        selectedCount={3000}
        totalMatching={3000}
        allMatchingSelected
        actions={actions}
        onClear={jest.fn()}
        onSelectAllMatching={jest.fn()}
      />,
    );
    expect(screen.getByText('All 3000 selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /select all/i })).not.toBeInTheDocument();
  });

  it('clears selection', async () => {
    const user = userEvent.setup();
    const onClear = jest.fn();
    render(<BulkActionBar selectedCount={3} actions={actions} onClear={onClear} />);
    await user.click(screen.getByRole('button', { name: /clear selection/i }));
    expect(onClear).toHaveBeenCalled();
  });
});
