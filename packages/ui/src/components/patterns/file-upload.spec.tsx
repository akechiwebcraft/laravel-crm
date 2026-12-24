import * as React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileUpload } from './file-upload';

function makeFile(name: string, sizeBytes: number, type = 'text/plain'): File {
  const file = new File(['x'.repeat(Math.min(sizeBytes, 1024))], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('FileUpload', () => {
  it('renders a drop zone with a click-to-upload affordance', () => {
    render(<FileUpload onUpload={jest.fn()} />);
    expect(screen.getByText('Click to upload')).toBeInTheDocument();
  });

  it('uploads a selected file and shows it as done once onUpload resolves', async () => {
    const user = userEvent.setup();
    const onUpload = jest.fn().mockResolvedValue(undefined);
    render(<FileUpload onUpload={onUpload} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = makeFile('report.pdf', 1024, 'application/pdf');
    await user.upload(fileInput, file);

    expect(onUpload).toHaveBeenCalledWith(file, expect.any(Function));
    await waitFor(() => expect(screen.getByText('Uploaded')).toBeInTheDocument());
  });

  it('rejects a file over the max size client-side without calling onUpload', async () => {
    const onUpload = jest.fn().mockResolvedValue(undefined);
    render(<FileUpload onUpload={onUpload} maxSizeBytes={1024 * 1024} />);

    // Dropped (not picked via the native input) so this exercises the
    // component's own `validate()` rather than the browser's native
    // `accept`-attribute filtering, which only applies to the file picker.
    const dropZone = screen.getByRole('button');
    const tooBig = makeFile('huge.pdf', 5 * 1024 * 1024, 'application/pdf');
    fireEvent.drop(dropZone, { dataTransfer: { files: [tooBig] } });

    expect(onUpload).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/exceeds the 1MB limit/)).toBeInTheDocument());
  });

  it('rejects a disallowed MIME type client-side', async () => {
    const onUpload = jest.fn().mockResolvedValue(undefined);
    render(<FileUpload onUpload={onUpload} accept={['application/pdf']} />);

    const dropZone = screen.getByRole('button');
    const wrongType = makeFile('script.exe', 10, 'application/x-msdownload');
    fireEvent.drop(dropZone, { dataTransfer: { files: [wrongType] } });

    expect(onUpload).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/not an allowed file type/)).toBeInTheDocument());
  });

  it('shows an error state and a dismiss button when onUpload rejects', async () => {
    const user = userEvent.setup();
    const onUpload = jest.fn().mockRejectedValue(new Error('quota exceeded'));
    render(<FileUpload onUpload={onUpload} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, makeFile('a.txt', 10));

    await waitFor(() => expect(screen.getByText('quota exceeded')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });
});
