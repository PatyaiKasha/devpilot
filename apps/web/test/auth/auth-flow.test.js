// @vitest-environment jsdom
// Sign-in flow (ADR-002): the gate around the shell, the sign-in page and
// sign-out, with a fake Supabase client.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({
  pathname: '/projects',
  query: {},
  asPath: '/projects?status=active',
  isReady: true,
  replace: vi.fn(),
  events: { on: vi.fn(), off: vi.fn() },
  beforePopState: vi.fn(),
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: App } = await import('../../src/pages/_app.js');
const { default: SignInPage } = await import('../../src/pages/sign-in.js');
const { useUnsavedChanges } = await import('../../src/unsaved-changes/unsaved-changes-provider.js');

const sessionFor = (email) => ({ access_token: 'header.payload.signature', user: { email } });

/** A stand-in for the Supabase client: only `auth`, as the app uses it. */
function fakeAuthClient({ session = null } = {}) {
  let current = session;
  let listener = () => {};
  const emit = (event, next) => {
    current = next;
    act(() => listener(event, next));
  };
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: current }, error: null })),
    onAuthStateChange: vi.fn((callback) => {
      listener = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    signInWithPassword: vi.fn(async ({ email, password }) => {
      if (password !== 'correct horse') {
        return { data: {}, error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
      }
      emit('SIGNED_IN', sessionFor(email));
      return { data: { session: current }, error: null };
    }),
    signOut: vi.fn(async () => {
      emit('SIGNED_OUT', null);
      return { error: null };
    }),
  };
  return { auth, emit };
}

function PrivatePage() {
  return <h1>Private content</h1>;
}

function FormPage() {
  const [text, setText] = useState('');
  useUnsavedChanges(text !== '');
  return <input aria-label="Notes" value={text} onChange={(event) => setText(event.target.value)} />;
}

const RETURN_PATH_KEY = 'devpilot.signInReturnPath';

afterEach(() => {
  window.sessionStorage.clear();
  router.pathname = '/projects';
  router.query = {};
  router.asPath = '/projects?status=active';
  router.replace.mockReset();
});

describe('auth gate', () => {
  it('shows nothing private while the session loads', () => {
    const client = fakeAuthClient();
    client.auth.getSession.mockReturnValue(new Promise(() => {}));
    render(<App Component={PrivatePage} pageProps={{}} authClient={client} />);
    expect(screen.getByRole('status').textContent).toBe('Loading your workspace…');
    expect(screen.queryByText('Private content')).toBeNull();
  });

  it('sends a signed-out user to sign-in and remembers the current path outside the URL', async () => {
    render(<App Component={PrivatePage} pageProps={{}} authClient={fakeAuthClient()} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'));
    expect(window.sessionStorage.getItem(RETURN_PATH_KEY)).toBe('/projects?status=active');
    expect(screen.queryByText('Private content')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('renders the shell and the page for a signed-in user, with Sign out', async () => {
    render(<App Component={PrivatePage} pageProps={{}} authClient={fakeAuthClient({ session: sessionFor('me@example.com') })} />);
    expect(await screen.findByText('Private content')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    expect(signOut.getAttribute('title')).toBe('Signed in as me@example.com');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('signs out locally and returns to sign-in', async () => {
    const client = fakeAuthClient({ session: sessionFor('me@example.com') });
    render(<App Component={PrivatePage} pageProps={{}} authClient={client} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    await waitFor(() => expect(screen.queryByText('Private content')).toBeNull());
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('asks before signing out drops unsaved input', async () => {
    const client = fakeAuthClient({ session: sessionFor('me@example.com') });
    render(<App Component={FormPage} pageProps={{}} authClient={client} />);
    const field = await screen.findByLabelText('Notes');
    await userEvent.type(field, 'Typed');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(client.auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Notes').value).toBe('Typed');

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(client.auth.signOut).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByLabelText('Notes')).toBeNull());
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  });

  it('leaves the app as is when the session ends elsewhere (401, expiry)', async () => {
    const client = fakeAuthClient({ session: sessionFor('me@example.com') });
    render(<App Component={PrivatePage} pageProps={{}} authClient={client} />);
    await screen.findByText('Private content');
    client.emit('SIGNED_OUT', null);
    await waitFor(() => expect(screen.queryByText('Private content')).toBeNull());
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('renders the app without a session when sign-in is off', () => {
    render(<App Component={PrivatePage} pageProps={{}} authClient={null} />);
    expect(screen.getByText('Private content')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });
});

describe('sign-in page', () => {
  const renderSignIn = (client) => {
    router.pathname = '/sign-in';
    return render(<App Component={SignInPage} pageProps={{}} authClient={client} />);
  };

  async function fillIn(password) {
    await userEvent.type(await screen.findByLabelText(/Email/), 'me@example.com');
    await userEvent.type(screen.getByLabelText(/Password/), password);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  }

  it('renders outside the shell, with no signup', async () => {
    renderSignIn(fakeAuthClient());
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in to DevPilot' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(screen.queryByText(/sign up|create account/i)).toBeNull();
    expect(screen.getByLabelText(/Password/).getAttribute('autocomplete')).toBe('current-password');
  });

  it('shows one message for wrong credentials and keeps the user on the page', async () => {
    const client = fakeAuthClient();
    renderSignIn(client);
    await fillIn('wrong');
    expect((await screen.findByRole('alert')).textContent).toBe('The email or password is incorrect.');
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'me@example.com', password: 'wrong' });
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in' }).disabled).toBe(false);
  });

  it('returns to the remembered path after signing in, once', async () => {
    window.sessionStorage.setItem(RETURN_PATH_KEY, '/tasks?taskId=1');
    renderSignIn(fakeAuthClient());
    await fillIn('correct horse');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/tasks?taskId=1'));
    expect(window.sessionStorage.getItem(RETURN_PATH_KEY)).toBeNull();
  });

  it('ignores a next query parameter: links cannot choose the destination', async () => {
    router.query = { next: '/tasks' };
    renderSignIn(fakeAuthClient({ session: sessionFor('me@example.com') }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
  });

  it('never returns to another origin', async () => {
    window.sessionStorage.setItem(RETURN_PATH_KEY, '//evil.example/phish');
    renderSignIn(fakeAuthClient({ session: sessionFor('me@example.com') }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
  });

  it('moves on to the app when sign-in is off', async () => {
    renderSignIn(null);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('heading', { name: 'Sign in to DevPilot' })).toBeNull();
  });
});
