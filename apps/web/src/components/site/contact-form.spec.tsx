import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ContactForm } from './contact-form';

const jsonOk = (body: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);

/** Fill the required fields and submit. */
function submit(over: Record<string, string> = {}) {
  const values = { name: 'Ada Lovelace', email: 'ada@example.com', ...over };
  for (const [name, value] of Object.entries(values)) {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
    if (field) fireEvent.change(field, { target: { value } });
  }
  fireEvent.submit(screen.getByRole('button', { name: /request a demo/i }).closest('form')!);
}

describe('<ContactForm />', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn().mockReturnValue(jsonOk({ ok: true }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => jest.resetAllMocks());

  it('marks the two required fields and leaves the rest optional', () => {
    render(<ContactForm />);
    expect(document.querySelector('[name="name"]')).toBeRequired();
    expect(document.querySelector('[name="email"]')).toBeRequired();
    expect(document.querySelector('[name="company"]')).not.toBeRequired();
    expect(document.querySelector('[name="message"]')).not.toBeRequired();
  });

  it('posts every collected field, message included', async () => {
    render(<ContactForm />);
    submit({ company: 'AE Ltd', phone: '+1 555 0100', message: 'Need 500 seats.' });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/leads');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      company: 'AE Ltd',
      phone: '+1 555 0100',
      message: 'Need 500 seats.',
    });
  });

  it('replaces the form with a confirmation on success', async () => {
    render(<ContactForm />);
    submit();
    expect(await screen.findByText(/we'll be in touch/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /request a demo/i })).not.toBeInTheDocument();
  });

  it('records consent after a successful capture, without blocking it', async () => {
    render(<ContactForm />);
    submit();
    await screen.findByText(/we'll be in touch/i);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/consent');
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      email: 'ada@example.com',
      source: 'MARKETING_LEAD_CAPTURE',
      granted: true,
    });
  });

  it('still confirms when consent recording fails', async () => {
    fetchMock
      .mockReturnValueOnce(jsonOk({ ok: true }))
      .mockRejectedValueOnce(new Error('consent service down'));
    render(<ContactForm />);
    submit();
    expect(await screen.findByText(/we'll be in touch/i)).toBeInTheDocument();
  });

  it('surfaces the server-supplied error and keeps the form filled in', async () => {
    fetchMock.mockReturnValue(
      Promise.resolve({
        ok: false,
        status: 422,
        json: () => Promise.resolve({ ok: false, error: 'Please enter a valid email address.' }),
      } as Response),
    );
    render(<ContactForm />);
    submit();

    expect(await screen.findByText('Please enter a valid email address.')).toBeInTheDocument();
    // The form must survive a rejection — retyping everything loses the lead.
    expect(screen.getByRole('button', { name: /request a demo/i })).toBeInTheDocument();
    expect(document.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe('Ada Lovelace');
  });

  it('reports a network failure without leaving the button stuck', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<ContactForm />);
    submit();

    expect(await screen.findByText(/network error/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /request a demo/i })).toBeEnabled();
  });

  it('disables the button while submitting so a double-click cannot double-post', async () => {
    let release: (v: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => { release = resolve; }));
    render(<ContactForm />);
    submit();

    const button = await screen.findByRole('button', { name: /submitting/i });
    expect(button).toBeDisabled();

    release({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) } as Response);
    await screen.findByText(/we'll be in touch/i);
  });
});
