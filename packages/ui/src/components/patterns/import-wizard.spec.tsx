import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportWizard, type ImportWizardField } from './import-wizard';

const fields: ImportWizardField[] = [
  { key: 'name', label: 'Name', required: true },
  { key: 'email', label: 'Email' },
];

function makeFile(content: string, name = 'leads.csv'): File {
  const file = new File([content], name, { type: 'text/csv' });
  // jsdom's File may not implement .text() — polyfill for the wizard's reader.
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  }
  return file;
}

function setup(overrides: Partial<React.ComponentProps<typeof ImportWizard>> = {}) {
  const onStage = jest.fn().mockResolvedValue({
    jobId: 'job1',
    sourceColumns: ['Name', 'Email'],
    detectedMapping: { Name: 'name', Email: 'email' },
    sample: [{ Name: 'Ada', Email: 'ada@x.com' }],
    duplicatesInFile: 0,
  });
  const onMap = jest.fn().mockResolvedValue(undefined);
  const onValidate = jest.fn().mockResolvedValue({
    total: 3,
    valid: 2,
    invalid: 1,
    dryRun: { creates: 2, updates: 0, skips: 0 },
  });
  const onCommit = jest.fn().mockResolvedValue({ created: 2, updated: 0, skipped: 0, failed: 0 });
  const onDone = jest.fn();
  render(
    <ImportWizard
      fields={fields}
      onStage={onStage}
      onMap={onMap}
      onValidate={onValidate}
      onCommit={onCommit}
      onDone={onDone}
      errorsCsvHref={(id) => `/errors/${id}`}
      {...overrides}
    />,
  );
  return { onStage, onMap, onValidate, onCommit, onDone };
}

describe('ImportWizard', () => {
  it('walks upload → map → review → done with mapped fields committed once', async () => {
    const user = userEvent.setup();
    const { onStage, onMap, onValidate, onCommit, onDone } = setup();

    // Upload
    await user.upload(screen.getByLabelText(/choose a csv file/i), makeFile('Name,Email\nAda,ada@x.com'));
    await waitFor(() => expect(onStage).toHaveBeenCalled());

    // Map step shows detected mapping; Validate proceeds.
    await waitFor(() => expect(screen.getByRole('button', { name: /validate/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /validate/i }));

    await waitFor(() => expect(onMap).toHaveBeenCalledWith('job1', { Name: 'name', Email: 'email' }, 'skip'));
    expect(onValidate).toHaveBeenCalledWith('job1');

    // Review shows the dry-run + an error-report link for the invalid row.
    await waitFor(() => expect(screen.getByText(/download the 1-row error report/i)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /import 2 rows/i }));

    await waitFor(() => expect(onCommit).toHaveBeenCalledTimes(1));
    expect(onDone).toHaveBeenCalled();
    expect(screen.getByText(/import complete/i)).toBeInTheDocument();
  });

  it('keeps Validate disabled until a required field is mapped', async () => {
    const user = userEvent.setup();
    setup({
      onStage: jest.fn().mockResolvedValue({
        jobId: 'job1',
        sourceColumns: ['Email'],
        detectedMapping: { Email: 'email' }, // no name mapping
        sample: [],
        duplicatesInFile: 0,
      }),
    });
    await user.upload(screen.getByLabelText(/choose a csv file/i), makeFile('Email\nada@x.com'));
    await waitFor(() => expect(screen.getByRole('button', { name: /validate/i })).toBeDisabled());
    expect(screen.getByText(/map required field/i)).toBeInTheDocument();
  });
});
