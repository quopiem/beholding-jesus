import { useEffect, useState, type FormEvent } from 'react';
import { Clock, ShieldCheck, X } from 'lucide-react';
import { AdminService } from '../services/adminService';
import type { UserProfile } from '../types';
import { HeaderDialog } from './HeaderDialog';

interface Props {
  user: UserProfile;
  onClose: () => void;
}

export function AdminApplicationDialog({ user, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(() =>
    AdminService.getAdminRequests().find(r => r.userId === user.id)?.status === 'pending'
  );

  useEffect(() => {
    let active = true;
    void AdminService.refreshMemberApplication(user.id).then(request => {
      if (active) setPending(request?.status === 'pending');
    });
    return () => { active = false; };
  }, [user.id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || pending) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await AdminService.submitAdminRequest(user, reason);
      if (result.success || AdminService.getAdminRequests().find(r => r.userId === user.id)?.status === 'pending') {
        setPending(true);
      } else {
        setError(result.error || 'Could not submit your application. Please try again.');
      }
    } catch {
      setError('Could not confirm submission. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <HeaderDialog centered label="Apply for Admin" onClose={onClose}>
      <div className="min-h-0 overflow-y-auto overscroll-contain rounded-2xl bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
        <div className="sticky top-0 flex items-center gap-2 px-4 py-3 bg-white dark:bg-slate-900 border-b border-stone-200 dark:border-slate-700">
          <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <h2 className="font-bold">Apply for Admin</h2>
          <button type="button" aria-label="Close application" onClick={onClose} className="ml-auto p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>
        {pending ? (
          <div role="status" className="p-5 space-y-3 text-sm">
            <p className="flex gap-2 items-center font-semibold"><Clock className="w-4 h-4" />Application pending review</p>
            <p>The Super Admin will review your request. You can check the status in Profile.</p>
            <button type="button" onClick={onClose} className="w-full rounded-xl bg-purple-900 py-3 text-white font-semibold">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className="p-4 space-y-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">Tell the Super Admin which church responsibilities require admin access.</p>
            <div>
              <label htmlFor="admin-reason" className="font-semibold">Reason for applying</label>
              <textarea
                id="admin-reason" rows={4} required value={reason} disabled={submitting}
                onChange={event => setReason(event.target.value)}
                placeholder="For example, I manage Sunday announcements for the media team."
                className="mt-2 w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-3 text-base focus:ring-2 focus:ring-purple-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">At least 10 characters</p>
            </div>
            {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2 text-xs font-semibold">
              <button type="button" onClick={onClose} className="px-3 py-3">Cancel</button>
              <button type="submit" disabled={submitting || reason.trim().length < 10}
                className="rounded-xl px-4 py-3 bg-purple-900 text-white disabled:opacity-50">
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
            </div>
          </form>
        )}
      </div>
    </HeaderDialog>
  );
}
