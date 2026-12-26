import { link } from '@/lib/url';
import { useState } from 'react';
import { useHydrated } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, messageOf, setStaffMode } from '@/lib/api';

export default function Login() {
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    if (!email || !password) return setProblem('Enter your email and password.');
    setBusy(true);
    setProblem(null);
    try {
      await api('/staff/login', { method: 'POST', body: { email, password } });
      setStaffMode('authorized');
      window.location.assign(link('/staff'));
    } catch (failure) {
      setProblem(messageOf(failure));
      setBusy(false);
    }
  }
  return (
    // Should the browser ever submit this itself, POST keeps the password out of the address.
    <form className="login-form" method="post" onSubmit={submit} noValidate>
      {problem && <Problem>{problem}</Problem>}
      <div>
        <label htmlFor="email">Work email</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="btn" type="submit" disabled={busy || !hydrated}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
