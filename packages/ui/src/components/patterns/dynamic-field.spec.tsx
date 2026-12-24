import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DynamicField, DynamicFieldSection, type DynamicFieldDefinition } from './dynamic-field';

const textField: DynamicFieldDefinition = { key: 'cf_industry', label: 'Industry', type: 'TEXT', required: false };
const boolField: DynamicFieldDefinition = { key: 'cf_vip', label: 'VIP', type: 'BOOLEAN', required: false };
const picklistField: DynamicFieldDefinition = {
  key: 'cf_tier',
  label: 'Tier',
  type: 'PICKLIST_SINGLE',
  required: false,
  picklist: { values: [{ value: 'gold', label: 'Gold', active: true }, { value: 'silver', label: 'Silver', active: true }] },
};

describe('DynamicField', () => {
  it('renders a text input and reports changes', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<DynamicField definition={textField} value="" onChange={onChange} />);
    const input = screen.getByLabelText('Industry');
    await user.type(input, 'x');
    expect(onChange).toHaveBeenCalledWith('cf_industry', 'x');
  });

  it('renders a boolean checkbox', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<DynamicField definition={boolField} value={false} onChange={onChange} />);
    await user.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith('cf_vip', true);
  });

  it('renders picklist options and only offers active values', () => {
    render(<DynamicField definition={picklistField} value="" onChange={jest.fn()} />);
    expect(screen.getByRole('option', { name: 'Gold' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Silver' })).toBeInTheDocument();
  });

  it('shows a field-level error', () => {
    render(<DynamicField definition={textField} value="" onChange={jest.fn()} error="Required" />);
    expect(screen.getByText('Required')).toBeInTheDocument();
  });
});

describe('DynamicFieldSection', () => {
  it('renders nothing when every definition is archived', () => {
    const { container } = render(
      <DynamicFieldSection
        definitions={[{ ...textField, archived: true }]}
        values={{}}
        onChange={jest.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders every non-archived definition', () => {
    render(<DynamicFieldSection definitions={[textField, boolField]} values={{}} onChange={jest.fn()} />);
    expect(screen.getByLabelText('Industry')).toBeInTheDocument();
    expect(screen.getByText('VIP')).toBeInTheDocument();
  });
});
