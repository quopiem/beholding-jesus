import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, AlertCircle, Eye, EyeOff, UserPlus } from 'lucide-react';
import { AdminAuthService } from '../services/adminAuthService';
import { AdminRegistrationDialog } from './AdminRegistrationDialog';
import { ChurchBrand } from './ChurchBrand';
import { AdminUser } from '../types';

interface AdminLoginViewProps {
  onLoginSuccess: (user: AdminUser) => void;
  onGoToMemberApp: () => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({ onLoginSuccess, onGoToMemberApp }) => {
  const [identifier, setIdentifier] = useState('');
  const [applying, setApplying] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await AdminAuthService.login(identifier, password);
      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setError(result.error || 'Authentication failed. Please verify your credentials.');
      }
    } catch (err: any) {
      setError(err?.message || 'A network error occurred while connecting to Supabase.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-[#f7f7f4] text-[#132b43] grid grid-rows-[auto_1fr] md:grid-rows-1 md:grid-cols-2 lg:p-5">
      <section className="relative isolate overflow-hidden lg:rounded-[22px] bg-[#11293e] text-white flex flex-col justify-between px-6 py-5 md:p-10 xl:p-14">
        <div className="absolute inset-0 -z-10 admin-login-photo" />
        <ChurchBrand />
        <div className="hidden md:block max-w-sm">
          <div className="h-px w-12 bg-[#efcf8c] mb-5" />
          <blockquote className="font-display text-[clamp(2rem,3.6vw,4rem)] leading-[1.1] tracking-tight">
            Serve the Lord with gladness.
          </blockquote>
          <p className="mt-5 text-xs uppercase tracking-[0.22em] font-bold text-[#efcf8c]">Psalm 100:2</p>
        </div>
      </section>

      <div className="flex flex-col justify-center px-6 py-8 sm:px-10 md:py-12">
        <div className="w-full mx-auto max-w-[390px]">
          <button onClick={onGoToMemberApp} className="inline-flex gap-2 items-center text-sm text-slate-600 hover:text-black mb-7 md:mb-12">
            <ArrowLeft size={16} /> Back to member app
          </button>
          <h1 className="font-display text-4xl sm:text-[42px] leading-tight tracking-tight">Admin sign in</h1>
          <p className="text-sm text-slate-600 mt-2 mb-7">Use your approved church account to continue.</p>
          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block text-sm font-semibold">Username or email
              <input className="admin-input" name="identifier" autoComplete="username" autoCapitalize="none" required
                value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="Enter your username or email" />
            </label>
            <div>
              <label htmlFor="admin-password" className="block text-sm font-semibold">Password</label>
              <div className="relative">
                <input id="admin-password" name="password" autoComplete="current-password" required
                  type={showPassword ? 'text' : 'password'} placeholder="Enter your password"
                  className="admin-input pr-12" value={password} onChange={e => setPassword(e.target.value)} />
                <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)} className="absolute inset-y-0 right-0 px-4 text-slate-500">
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-red-800 text-sm flex gap-2">
                <AlertCircle size={18} className="shrink-0" />{error}
              </p>
            )}
            <button disabled={loading} className="admin-action w-full min-h-12" type="submit">
              {loading ? 'Signing in…' : 'Enter Admin Dashboard'} <ArrowRight size={17} />
            </button>
          </form>

          <div className="mt-7 pt-6 border-t border-slate-200 text-center">
            <p className="text-sm text-slate-600 mb-3">Need admin access?</p>
            <button type="button" aria-haspopup="dialog" disabled={loading}
              onClick={() => { setPassword(''); setError(null); setApplying(true); }}
              className="admin-secondary w-full min-h-12">
              <UserPlus size={17} /> Apply for Admin
            </button>
          </div>
        </div>
      </div>

      {applying && (
        <AdminRegistrationDialog
          onClose={() => setApplying(false)}
          onReturn={username => {
            setIdentifier(username);
            setShowPassword(false);
            setApplying(false);
          }}
        />
      )}
    </main>
  );
};
