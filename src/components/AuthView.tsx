import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

const HERO_IMAGE = '/src/assets/images/tallybook_ledger_hero_1797870645276.jpg';

export function AuthView() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError('Sign-in could not be completed. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="w-full border-b border-slate-200/80 bg-white">
        <div className="max-w-6xl mx-auto h-16 px-6 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            PocketPool
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <a href="#unified-ledger" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Unified Ledger
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
          </nav>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        {/* Hero Split */}
        <section id="unified-ledger" className="max-w-6xl w-full mx-auto px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#0D6E5C] mb-3 tracking-wide">
                Personal Finance &amp; Shared IOUs
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance] mb-5">
                Track every dollar you spend and every bill you split.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Stop double-counting group dinners in your budget. Log a shared expense once—PocketPool
                counts only your personal share toward your monthly budget while tracking who owes whom
                and your real bank cash flow.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-500">
                  Private cloud ledger · Synced across devices
                </span>
              </div>

              {error && (
                <p role="alert" className="mt-4 text-sm text-red-700">
                  {error}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="w-full h-full min-h-[300px] lg:min-h-[400px] rounded-xl overflow-hidden border border-slate-200 bg-slate-200">
                {imgFailed ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-200 to-slate-100 text-slate-600 p-8 text-center">
                    <span className="font-display text-2xl font-semibold text-slate-800 mb-1">PocketPool</span>
                    <span className="text-sm text-slate-500">Personal spending and shared balances</span>
                  </div>
                ) : (
                  <img
                    src={HERO_IMAGE}
                    alt="Minimalist linen-bound ledger notebook, white fountain pen, espresso cup, and dark green cardholder on cool stone desk"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            </div>
          </div>

          {/* 3-Column Reconciliation Strip below split */}
          <div id="how-it-works" className="mt-16 pt-12 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <p className="font-mono text-xs text-slate-400 mb-2">01</p>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                True personal share
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pay a $120 group dinner split four ways and only your $30 share counts against your
                dining budget—never inflating your monthly spend.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-slate-400 mb-2">02</p>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Simplified group balances
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Split equally, by exact amounts, or by percentage across trips and households. Debt
                simplification reduces multi-person IOUs to minimum transfers.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-slate-400 mb-2">03</p>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Reconciled cash flow
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Settlements flow directly into your bank cash flow ledger so your real savings rate
                stays distinct from pending friend reimbursements.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 py-6">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between text-xs text-slate-500">
          <span>PocketPool</span>
          <span>Personal finance &amp; shared expense ledger</span>
        </div>
      </footer>
    </div>
  );
}
