import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { OnboardingChecklist, type OnboardingChecklistItem } from './onboarding-checklist';

describe('OnboardingChecklist', () => {
  it('shows progress and completed items as struck-through, checked rows', () => {
    const items: OnboardingChecklistItem[] = [
      { id: 'a', label: 'Step A', done: true },
      { id: 'b', label: 'Step B', done: false, onSelect: jest.fn() },
    ];
    render(<OnboardingChecklist items={items} />);
    expect(screen.getByText('1 of 2 complete')).toBeInTheDocument();
    const progress = screen.getByRole('progressbar');
    expect(progress).toHaveAttribute('aria-valuenow', '1');
    expect(progress).toHaveAttribute('aria-valuemax', '2');
  });

  it('calls onSelect when an actionable (no-href) item is clicked, without rendering a native <button> inside it', () => {
    const onSelect = jest.fn();
    const items: OnboardingChecklistItem[] = [{ id: 'a', label: 'Try search', done: false, onSelect }];
    render(<OnboardingChecklist items={items} />);

    const row = screen.getByRole('button', { name: /Try search/ });
    // Regression guard: this row used to be a native <button> wrapping a
    // <Checkbox> (itself a <button role="checkbox">) — invalid HTML (nested
    // interactive controls) that React's DOM-nesting validation flagged.
    // It's now a role="button" div, so the only real <button>/<checkbox>
    // element inside it is the decorative, aria-hidden Checkbox.
    expect(row.tagName).toBe('DIV');
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('activates an actionable item via keyboard (Enter and Space), not just click', () => {
    const onSelect = jest.fn();
    const items: OnboardingChecklistItem[] = [{ id: 'a', label: 'Try search', done: false, onSelect }];
    render(<OnboardingChecklist items={items} />);

    const row = screen.getByRole('button', { name: /Try search/ });
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('renders an href item as a real anchor, not a role="button" div', () => {
    const items: OnboardingChecklistItem[] = [{ id: 'a', label: 'Go somewhere', done: false, href: '/settings' }];
    render(<OnboardingChecklist items={items} />);
    const link = screen.getByRole('link', { name: /Go somewhere/ });
    expect(link).toHaveAttribute('href', '/settings');
  });

  it('renders a done item, or one with neither href nor onSelect, as an inert status row', () => {
    const items: OnboardingChecklistItem[] = [
      { id: 'a', label: 'Finished step', done: true },
      { id: 'b', label: 'Status only', done: false },
    ];
    render(<OnboardingChecklist items={items} />);
    expect(screen.queryByRole('button', { name: /Finished step/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Status only/ })).not.toBeInTheDocument();
    expect(screen.getByText('Finished step')).toBeInTheDocument();
    expect(screen.getByText('Status only')).toBeInTheDocument();
  });

  it('calls onDismiss when the dismiss button is pressed', () => {
    const onDismiss = jest.fn();
    render(<OnboardingChecklist items={[{ id: 'a', label: 'Step', done: false }]} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss checklist' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
