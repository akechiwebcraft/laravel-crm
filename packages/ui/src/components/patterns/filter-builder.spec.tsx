import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  FilterBuilder,
  emptyFilterGroup,
  parseFilterGroup,
  serializeFilterGroup,
  type FilterField,
  type FilterGroup,
} from './filter-builder';

const fields: FilterField[] = [
  { key: 'status', label: 'Status', operators: ['eq', 'neq'], options: [{ value: 'new', label: 'New' }] },
  { key: 'name', label: 'Name', operators: ['contains', 'eq'] },
];

describe('FilterBuilder — serialize/parse', () => {
  it('round-trips a group through base64url', () => {
    const group: FilterGroup = {
      combinator: 'or',
      conditions: [{ field: 'status', operator: 'eq', value: 'new' }],
    };
    const encoded = serializeFilterGroup(group);
    expect(encoded).not.toBe('');
    expect(parseFilterGroup(encoded)).toEqual(group);
  });

  it('serializes to empty when no condition has a value', () => {
    expect(serializeFilterGroup({ combinator: 'and', conditions: [{ field: 'x', operator: 'eq', value: '' }] })).toBe('');
  });

  it('parse returns an empty group for garbage input', () => {
    expect(parseFilterGroup('!!!not-base64!!!')).toEqual(emptyFilterGroup());
    expect(parseFilterGroup(null)).toEqual(emptyFilterGroup());
  });
});

describe('FilterBuilder — interaction', () => {
  function Harness() {
    const [group, setGroup] = React.useState<FilterGroup>(emptyFilterGroup());
    return <FilterBuilder fields={fields} value={group} onChange={setGroup} />;
  }

  it('adds and removes a condition', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /add condition/i }));
    expect(screen.getByLabelText('Field')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /remove condition/i }));
    expect(screen.queryByLabelText('Field')).not.toBeInTheDocument();
  });

  it('renders an options select for a field that declares options', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /add condition/i }));
    // First field is `status`, which has options → a Value <select>.
    const valueSelect = screen.getByLabelText('Value') as HTMLSelectElement;
    expect(valueSelect.tagName).toBe('SELECT');
  });
});
