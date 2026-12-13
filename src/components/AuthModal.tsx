import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { useAuth } from '../context/AuthContext.tsx';
import { createPhoneRecaptcha, requestPhoneOtp } from '../lib/firebase.ts';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    closeAuthModal,
    loginWithGoogle,
    loginWithEmail,
    signupWithEmail,
    resetPassword,
    refreshUser,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup' | 'otp' | 'forgot'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+91');
  const [otpCode, setOtpCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (!authModalOpen) {
      setError('');
      setInfo('');
      setBusy(false);
    }
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await loginWithGoogle();
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await resetPassword(email.trim());
        setInfo('Password reset link sent to your email.');
        setBusy(false);
        return;
      }
      if (mode === 'signup') {
        if (!fullName.trim() || password.length < 6) {
          setError('Enter your name and a password of at least 6 characters.');
          setBusy(false);
          return;
        }
        await signupWithEmail(fullName.trim(), email.trim(), password);
      } else {
        await loginWithEmail(email.trim(), password);
      }
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const formatted = phone.trim().startsWith('+') ? phone.trim() : `+91${phone.trim()}`;
    if (formatted.length < 11) {
      setError('Enter a valid 10-digit Indian mobile number (+91...).');
      return;
    }
    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = createPhoneRecaptcha('taqvion-recaptcha-container');
      }
      const result = await requestPhoneOtp(formatted, recaptchaRef.current);
      setConfirmation(result);
      setInfo(`6-digit OTP sent to ${formatted}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Note: Firebase Phone SMS requires Phone Auth enabled in Firebase Console.`
          : 'Could not send mobile OTP.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation || !otpCode.trim()) return;
    setError('');
    setBusy(true);
    try {
      await confirmation.confirm(otpCode.trim());
      await refreshUser();
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-[#071B3A] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-xs font-semibold text-[#071B3A]">
          <ShieldCheck className="w-4 h-4 text-[#12D9FF]" />
          TAQVION FOOD Account Access
        </div>
        <h2 className="mt-1 font-display text-xl font-bold text-[#071B3A]">
          {mode === 'signup'
            ? 'Create Customer Account'
            : mode === 'otp'
              ? 'Sign In with Mobile OTP'
              : mode === 'forgot'
                ? 'Reset Your Password'
                : 'Sign In to TAQVION FOOD'}
        </h2>

        {/* Auth Method Switcher */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 bg-[#F5F7FA] p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2 rounded-lg cursor-pointer ${
              mode === 'login' || mode === 'forgot' ? 'bg-white text-[#071B3A] shadow-xs' : 'text-slate-500'
            }`}
          >
            Email Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`py-2 rounded-lg cursor-pointer ${
              mode === 'signup' ? 'bg-white text-[#071B3A] shadow-xs' : 'text-slate-500'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('otp');
              setError('');
            }}
            className={`py-2 rounded-lg cursor-pointer ${
              mode === 'otp' ? 'bg-white text-[#071B3A] shadow-xs' : 'text-slate-500'
            }`}
          >
            Mobile OTP
          </button>
        </div>

        {/* Google One-Tap */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="mt-4 w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#071B3A] flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Continue with Google (Customer / Partner / Founder)</span>
        </button>

        <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
          <div className="flex-1 h-px bg-slate-200" />
          <span>OR</span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        {mode === 'otp' ? (
          <div className="space-y-3">
            {!confirmation ? (
              <form onSubmit={handleSendOtp} className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    Mobile Number (+91 India)
                  </label>
                  <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2">
                    <Phone className="w-4 h-4 text-slate-400" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98250 XXXXX"
                      className="w-full text-sm focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                >
                  {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3">
                <input
                  type="text"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="Enter 6-digit SMS OTP"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-center tracking-widest"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-[#12D9FF] text-[#071B3A] text-xs font-extrabold cursor-pointer"
                >
                  {busy ? 'Verifying...' : 'Verify OTP & Sign In'}
                </button>
              </form>
            )}
            <div id="taqvion-recaptcha-container" />
          </div>
        ) : (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Email Address</label>
              <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2">
                <Mail className="w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full text-sm focus:outline-none"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Password</label>
                <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2">
                  <KeyRound className="w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full text-sm focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-xs font-semibold text-[#071B3A] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#071B3A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'forgot'
                    ? 'Send Password Reset Email'
                    : 'Sign In'}
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-xs text-rose-600 font-medium">{error}</p>}
        {info && <p className="mt-3 text-xs text-emerald-700 font-medium">{info}</p>}
      </div>
    </div>
  );
};
