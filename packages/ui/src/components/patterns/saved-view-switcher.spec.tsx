import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { SavedViewSwitcher, type SavedViewSummary } from './saved-view-switcher';

const views: SavedViewSummary[] = [
  { id: 'v1', name: 'My leads', shared: false, isDefault: false, personal: true },
  { id: 'v2', name: 'Hot leads', shared: true, isDefault: false, personal: false },
];

describe('SavedViewSwitcher', () => {
  it('labels the trigger with the active view name', () => {
    render(
      <SavedViewSwitcher
        views={views}
        activeId="v2"
        onApply={jest.fn()}
        onSaveCurrent={jest.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /hot leads/i })).toBeInTheDocument();
  });

  it('falls back to "Views" when nothing is applied', () => {
    render(<SavedViewSwitcher views={views} onApply={jest.fn()} onSaveCurrent={jest.fn()} />);
    expect(screen.getByRole('button', { name: /^views$/i })).toBeInTheDocument();
  });
});
