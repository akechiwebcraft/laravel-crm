import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LoginForm } from './login-form';

const replace = jest.fn();
const refresh = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace, refresh }),
  useSearchParams: () => currentParams,
}));

const post = jest.fn();
jest.mock('@/lib/api-client', () => {
  const actual = jest.requireActual('@/lib/api-client');
  return { ...actual, api: { post: (...args: unknown[]) => post(...args) } };
});

// Imported after the mock so it's the real class (only `api.post` is mocked above).
import { ClientApiError } from '@/lib/api-client';

function fill(values: { tenant?: string; email?: string; password?: string; mfa?: string }) {
  if (values.tenant !== undefined) fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: values.tenant } });
  if (values.email !== undefined) fireEvent.change(screen.getByLabelText('Email'), { target: { value: values.email } });
  if (values.password !== undefined) fireEvent.change(screen.getByLabelText('Password'), { target: { value: values.password } });
  if (values.mfa !== undefined) fireEvent.change(screen.getByLabelText('Authenticator code'), { target: { value: values.mfa } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
}

describe('<LoginForm />', () => {
  beforeEach(() => {
    post.mockReset();
    replace.mockClear();
    refresh.mockClear();
    currentParams = new URLSearchParams();
  });

  it('posts workspace, email and password to /auth/login', async () => {
    post.mockResolvedValue({ success: true, data: { user: {} } });
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/auth/login', {
        tenant: 'acme',
        email: 'ada@example.com',
        password: 'hunter2',
        mfaCode: undefined,
      }),
    );
  });

  it('redirects to ?next= (defaulting to /portal/dashboard) on success', async () => {
    post.mockResolvedValue({ success: true, data: { user: {} } });
    currentParams = new URLSearchParams('next=/portal/settings');
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/settings'));
    expect(refresh).toHaveBeenCalled();
  });

  it('defaults the post-login redirect to /portal/dashboard with no ?next=', async () => {
    post.mockResolvedValue({ success: true, data: { user: {} } });
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/dashboard'));
  });

  it('surfaces the server error message on a rejected credential check', async () => {
    post.mockRejectedValue(new ClientApiError('Invalid email or password', { code: 'INVALID_CREDENTIALS' }));
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'wrong' });
    submit();

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('reveals the authenticator-code field on MFA_REQUIRED instead of silently failing', async () => {
    post.mockRejectedValue(
      new ClientApiError('Multi-factor authentication code required', {
        code: 'MFA_REQUIRED',
        errors: [{ code: 'MFA_REQUIRED', message: 'Multi-factor authentication code required' }],
      }),
    );
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();

    expect(await screen.findByLabelText('Authenticator code')).toBeInTheDocument();
    expect(screen.getByText('Two-factor required')).toBeInTheDocument();
  });

  it('includes the mfaCode once entered, on the retry submit', async () => {
    post.mockRejectedValueOnce(
      new ClientApiError('MFA required', { code: 'MFA_REQUIRED', errors: [{ code: 'MFA_REQUIRED', message: 'MFA required' }] }),
    );
    post.mockResolvedValueOnce({ success: true, data: { user: {} } });
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();
    await screen.findByLabelText('Authenticator code');

    fill({ mfa: '123456' });
    submit();

    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith('/auth/login', {
        tenant: 'acme',
        email: 'ada@example.com',
        password: 'hunter2',
        mfaCode: '123456',
      }),
    );
  });

  it('shows a generic message on a non-API failure (e.g. network error)', async () => {
    post.mockRejectedValue(new Error('fetch failed'));
    render(<LoginForm />);
    fill({ tenant: 'acme', email: 'ada@example.com', password: 'hunter2' });
    submit();

    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
  });

  it('shows the idle-signout reason banner from ?reason=idle', () => {
    currentParams = new URLSearchParams('reason=idle');
    render(<LoginForm />);
    expect(screen.getByText('You were signed out due to inactivity.')).toBeInTheDocument();
  });
});
