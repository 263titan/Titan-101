import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Hexagon, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { useLauncherStore } from '../store/launcher-store.js';

// ─────────────────────────────────────────────────────────────────────────────
// LoginScreen — Clean, professional centered login with aurora background
// ─────────────────────────────────────────────────────────────────────────────

export function LoginScreen() {
  const { checkAuth } = useLauncherStore();
  const [step, setStep] = useState<'idle' | 'waiting' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const unsubSuccess = window.titan.auth.onCallbackSuccess(async () => {
      setStep('idle');
      await checkAuth();
    });
    const unsubError = window.titan.auth.onCallbackError(({ error }) => {
      setStep('error');
      setErrorMsg(error);
    });
    return () => { unsubSuccess(); unsubError(); };
  }, [checkAuth]);

  const handleLogin = async () => {
    setStep('waiting');
    setErrorMsg('');
    try { await window.titan.auth.openLogin(); }
    catch (e) {
      setStep('error');
      setErrorMsg(e instanceof Error ? e.message : 'Failed to open login browser');
    }
  };

  return (
    <div className="titan-command-center" style={{ gridTemplateColumns: '1fr' }}>
      <div className="titan-aurora" />

      {/* Grid overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.02]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(146,215,189,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(146,215,189,0.06) 1px, transparent 1px)',
          backgroundSize: '80px 80px',
          zIndex: 1,
        }}
      />

      <motion.div
        className="relative z-10 flex flex-col items-center justify-center h-full w-full"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.4, 0, 0.2, 1] }}
      >
        <div className="flex flex-col items-center w-full max-w-[380px] px-6">
          {/* Logo */}
          <motion.div
            className="flex flex-col items-center mb-10"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
          >
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mb-5"
              style={{
                background: 'linear-gradient(135deg, rgba(31,138,109,0.12) 0%, rgba(31,138,109,0.04) 100%)',
                border: '1px solid rgba(31,138,109,0.15)',
                boxShadow: '0 0 60px rgba(31,138,109,0.1)',
              }}
            >
              <Hexagon size={32} style={{ color: '#92d7bd' }} strokeWidth={1.5} />
            </div>
            <h1 className="text-[20px] font-bold tracking-tight" style={{ color: 'var(--titan-text)' }}>
              Titan Production Suite
            </h1>
          </motion.div>

          {/* Login card */}
          <motion.div
            className="w-full rounded-2xl overflow-hidden"
            style={{
              background: 'var(--titan-bg-glass)',
              backdropFilter: 'blur(16px)',
              border: '1px solid var(--titan-border)',
            }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            <div className="p-6">
              <AnimatePresence mode="wait">
                {step === 'idle' && (
                  <motion.div
                    key="idle"
                    className="flex flex-col gap-4"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <button
                      onClick={() => void handleLogin()}
                      className="group relative w-full h-10 rounded-xl font-semibold text-[13px] text-white overflow-hidden transition-all duration-300 hover:shadow-[0_0_30px_rgba(31,138,109,0.25)] cursor-pointer"
                      style={{ background: 'linear-gradient(135deg, #1f8a6d 0%, #177a5f 100%)' }}
                    >
                      <span className="relative z-10 flex items-center justify-center gap-2">
                        Sign in with Titan Account
                        <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </button>
                    <p className="text-center text-[11px]" style={{ color: 'var(--titan-text-dim)' }}>
                      Don't have an account?{' '}
                      <a
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          void window.titan.system.openExternal('https://app.titan-suite.com/signup');
                        }}
                        className="hover:underline"
                        style={{ color: 'var(--titan-emerald)' }}
                      >
                        Sign up free
                      </a>
                    </p>
                  </motion.div>
                )}

                {step === 'waiting' && (
                  <motion.div
                    key="waiting"
                    className="flex flex-col items-center gap-4 py-2"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <Loader2 size={28} className="animate-spin" style={{ color: 'var(--titan-emerald)' }} />
                    <div className="text-center">
                      <p className="text-[13px] font-medium" style={{ color: 'var(--titan-text)' }}>
                        Waiting for browser sign-in…
                      </p>
                      <p className="text-[11px] mt-1" style={{ color: 'var(--titan-text-muted)' }}>
                        Complete sign-in in your browser.
                      </p>
                    </div>
                    <button
                      onClick={() => { setStep('idle'); setErrorMsg(''); }}
                      className="text-[11px] px-3 py-1 rounded-lg"
                      style={{ color: 'var(--titan-text-dim)', border: '1px solid var(--titan-border)' }}
                    >
                      Cancel
                    </button>
                  </motion.div>
                )}

                {step === 'error' && (
                  <motion.div
                    key="error"
                    className="flex flex-col gap-3"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div
                      className="flex items-start gap-2.5 p-3 rounded-lg"
                      style={{ background: 'rgba(228,79,47,0.06)', border: '1px solid rgba(228,79,47,0.15)' }}
                    >
                      <AlertCircle size={14} className="mt-0.5 flex-shrink-0" style={{ color: '#e44f2f' }} />
                      <div>
                        <p className="text-[12px] font-medium" style={{ color: '#e44f2f' }}>Sign-in failed</p>
                        <p className="text-[11px] mt-0.5" style={{ color: 'rgba(228,79,47,0.6)' }}>
                          {errorMsg || 'An unexpected error occurred.'}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => { setStep('idle'); setErrorMsg(''); }}
                      className="w-full h-9 rounded-xl font-medium text-[12px] text-white cursor-pointer"
                      style={{ background: 'linear-gradient(135deg, #1f8a6d 0%, #177a5f 100%)' }}
                    >
                      Try Again
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          {/* Footer links */}
          <motion.div
            className="flex gap-4 mt-8 text-[10px]"
            style={{ color: 'var(--titan-text-dim)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            {['Privacy Policy', 'Terms', 'Support'].map(label => (
              <button
                key={label}
                onClick={() => void window.titan.system.openExternal(`https://titan-suite.com/${label.toLowerCase().replace(/ /g, '-')}`)}
                className="hover:underline transition-colors"
              >
                {label}
              </button>
            ))}
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
