import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AttachmentList, type AttachmentListItem } from './attachment-list';

const clean: AttachmentListItem = {
  id: 'a1',
  displayName: 'spec.pdf',
  sizeBytes: 20480,
  scanStatus: 'CLEAN',
  createdAt: '2026-07-13T00:00:00Z',
};
const pending: AttachmentListItem = { ...clean, id: 'a2', displayName: 'pending.pdf', scanStatus: 'PENDING' };
const infected: AttachmentListItem = { ...clean, id: 'a3', displayName: 'eicar.txt', scanStatus: 'INFECTED' };

describe('AttachmentList', () => {
  it('shows the empty label when there are no attachments', () => {
    render(<AttachmentList attachments={[]} onDownload={jest.fn()} />);
    expect(screen.getByText('No files attached yet.')).toBeInTheDocument();
  });

  it('renders each attachment with its size and scan-status chip', () => {
    render(<AttachmentList attachments={[clean, pending, infected]} onDownload={jest.fn()} />);
    expect(screen.getByText('spec.pdf')).toBeInTheDocument();
    expect(screen.getAllByText('20.0 KB').length).toBe(3);
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Scanning…')).toBeInTheDocument();
    expect(screen.getByText('Infected — quarantined')).toBeInTheDocument();
  });

  it('disables download for a PENDING or INFECTED file, enables it for CLEAN', () => {
    render(<AttachmentList attachments={[clean, pending, infected]} onDownload={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Download spec.pdf' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Download pending.pdf' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download eicar.txt' })).toBeDisabled();
  });

  it('calls onDownload and opens the returned URL for a clean file', async () => {
    const user = userEvent.setup();
    const onDownload = jest.fn().mockResolvedValue('https://signed.example/file');
    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    render(<AttachmentList attachments={[clean]} onDownload={onDownload} />);

    await user.click(screen.getByRole('button', { name: 'Download spec.pdf' }));

    await waitFor(() => expect(onDownload).toHaveBeenCalledWith('a1'));
    expect(openSpy).toHaveBeenCalledWith('https://signed.example/file', '_blank', 'noopener,noreferrer');
    openSpy.mockRestore();
  });

  it('omits the delete button entirely when onDelete is not provided', () => {
    render(<AttachmentList attachments={[clean]} onDownload={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Delete spec.pdf' })).not.toBeInTheDocument();
  });

  it('respects canDelete to hide delete on a per-row basis', () => {
    render(
      <AttachmentList
        attachments={[clean, pending]}
        onDownload={jest.fn()}
        onDelete={jest.fn()}
        canDelete={(item) => item.id === 'a1'}
      />,
    );
    expect(screen.getByRole('button', { name: 'Delete spec.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete pending.pdf' })).not.toBeInTheDocument();
  });

  it('calls onDelete when the delete button is pressed', async () => {
    const user = userEvent.setup();
    const onDelete = jest.fn().mockResolvedValue(undefined);
    render(<AttachmentList attachments={[clean]} onDownload={jest.fn()} onDelete={onDelete} />);
    await user.click(screen.getByRole('button', { name: 'Delete spec.pdf' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('a1'));
  });
});
