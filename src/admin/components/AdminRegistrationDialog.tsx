import { useState, type FormEvent } from 'react';
import { Clock, ShieldCheck, X } from 'lucide-react';
import { HeaderDialog } from '../../components/HeaderDialog';
import { supabase } from '../../lib/supabase';
import { AuthService } from '../../services/authService';
import {
  AdminService, DESIGNATED_SUPER_ADMIN_EMAIL, DESIGNATED_SUPER_ADMIN_USERNAME
} from '../../services/adminService';

interface Props {
  onClose: () => void;
  onReturn: (username: string) => void;
}

const field = 'mt-1 block w-full rounded-xl border border-[#DDD0C8] bg-[#FAF7F5] px-3 py-2 text-base font-normal focus:ring-2 focus:ring-[#8C5858]/30';

export function AdminRegistrationDialog({ onClose, onReturn }: Props) {
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState('');

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    const username = value('username').trim().toLowerCase();
    const email = value('email').trim().toLowerCase();
    const reason = value('reason').trim();
    if (!supabase) return setError('Connect to the church server to apply.');
    if (username === DESIGNATED_SUPER_ADMIN_USERNAME || email === DESIGNATED_SUPER_ADMIN_EMAIL) {
      return setError('This account is reserved for the Super Admin.');
    }
    if (reason.length < 10) return setError('Please give a reason of at least 10 characters.');
    setBusy(true);
    setError('');
    let created = false;
    try {
      const result = existing
        ? await AuthService.verifyCredentials(username, value('password'))
        : await AuthService.register({
            fullName: value('fullName'), username, email, password: value('password'),
            confirmPassword: value('confirmPassword'), role: 'regular_member'
          });
      if (!result.success || !result.user) {
        setError(result.error || 'Could not verify this account.');
        return;
      }
      created = !existing;
      const response = await AdminService.submitAdminRequest(result.user, reason);
      if (response.success || response.request?.status === 'pending') {
        setSubmitted(username);
        return;
      }
      throw new Error(response.error || 'Could not submit your application.');
    } catch (err) {
      // Registration and applying are separate writes. Retry with the saved account.
      if (created) setExisting(true);
      const detail = err instanceof Error ? err.message : 'Please try again.';
      setError(created ? 'Your member account was created. Retry with that account. ' + detail : detail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <HeaderDialog centered label="Apply for Admin" onClose={busy ? () => {} : onClose}>
      <div className="min-h-0 overflow-y-auto overscroll-contain rounded-2xl bg-white text-[#302A29]">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#EBDCD5] bg-white px-4 py-2">
          <ShieldCheck className="w-5 h-5 text-[#8C5858]" />
          <h2 className="font-serif font-bold text-lg">Apply for Admin</h2>
          <button aria-label="Close application" disabled={busy} onClick={onClose} className="ml-auto p-2">
            <X className="w-5 h-5" />
          </button>
        </div>
        {submitted ? (
          <div role="status" className="space-y-4 p-5 text-sm">
            <p className="flex items-center gap-2 font-bold"><Clock className="w-4 h-4" />Application pending review</p>
            <p>Once the Super Admin approves your request, return here and sign in with <strong>@{submitted}</strong> and your password.</p>
            <button onClick={() => onReturn(submitted)} className="w-full rounded-xl bg-[#302A29] py-3 font-semibold text-white">Back to sign in</button>
          </div>
        ) : (
          <form onSubmit={apply} className="p-4 text-sm">
            <fieldset disabled={busy} className="space-y-3 min-w-0">
              <div className="grid grid-cols-2 rounded-xl bg-[#F8F3F0] p-1 text-xs">
                {[false, true].map(member => (
                  <button key={String(member)} type="button" aria-pressed={existing === member}
                    onClick={() => { setExisting(member); setError(''); }}
                    className="rounded-lg py-2.5 font-semibold aria-pressed:bg-white aria-pressed:text-[#784444] aria-pressed:shadow-sm">
                    {member ? 'Existing member' : 'New account'}
                  </button>
                ))}
              </div>
              <p className="text-xs leading-relaxed text-[#655956]">
                {existing ? 'Use your church app credentials.' : 'This creates a regular church member account.'} Admin access requires Super Admin approval.
              </p>
              {!existing && (
                <>
                  <label className="block font-semibold">Full name
                    <input name="fullName" autoComplete="name" required maxLength={100} className={field} />
                  </label>
                  <label className="block font-semibold">Email
                    <input name="email" type="email" autoComplete="email" required className={field} />
                  </label>
                </>
              )}
              <label className="block font-semibold">Username
                <input name="username" autoComplete="username" autoCapitalize="none" required className={field} />
              </label>
              <label className="block font-semibold">Password
                <input name="password" type="password" required autoComplete={existing ? 'current-password' : 'new-password'} className={field} />
              </label>
              {!existing && (
                <label className="block font-semibold">Confirm password
                  <input name="confirmPassword" type="password" autoComplete="new-password" required className={field} />
                  <span className="text-xs font-normal">Use 8 or more characters with letters and numbers.</span>
                </label>
              )}
              <label className="block font-semibold">Why do you need admin access?
                <textarea name="reason" rows={2} required minLength={10} maxLength={1000}
                  placeholder="Describe your church responsibilities" className={field} />
              </label>
              {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
              <button type="submit" className="w-full rounded-xl bg-[#784444] py-3 font-semibold text-white disabled:opacity-60">
                {busy ? 'Submitting...' : 'Submit Application'}
              </button>
            </fieldset>
          </form>
        )}
      </div>
    </HeaderDialog>
  );
}
