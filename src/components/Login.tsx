import React, { useState, useEffect } from 'react';
import { BookOpen, AlertCircle, ArrowRight, Loader2, Eye, EyeOff, KeyRound, X, Send } from 'lucide-react';
import { authenticateStudent, authenticateTeacher, db, doc, setDoc } from '../lib/db';
import { verifyAdminPassword } from '../lib/adminAuth';
import { isSupabaseConfigured } from '../lib/supabase';
import ThemeToggle from './ThemeToggle';
import PWAInstallButton from './PWAInstallButton';
import { useUI } from './UIProvider';
import { logActivity } from '../lib/activity-logger';
import { motion, AnimatePresence } from 'motion/react';
import loginCover from '../assets/images/login_cover_1786033509563.jpg';

export default function Login({ setRole }: { setRole: (role: string | null) => void }) {
  const [regNumber, setRegNumber] = useState(localStorage.getItem('jirvi_saved_reg') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(localStorage.getItem('jirvi_saved_reg') !== null);
  const { toast } = useUI();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [resetReg, setResetReg] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);

  useEffect(() => {
    localStorage.removeItem('jirvi_saved_password');

    let cancelled = false;
    const loadSavedCredential = async () => {
      try {
        if ('credentials' in navigator && navigator.credentials?.get) {
          const cred = (await navigator.credentials.get({
            password: true,
            mediation: 'optional',
          } as any)) as any;
          if (!cancelled && cred && cred.type === 'password') {
            if (cred.id) setRegNumber(cred.id);
            if (cred.password) setPassword(cred.password);
          }
        }
      } catch {
        // Ignore if Credential Management API is unavailable or blocked in frame
      }
    };

    loadSavedCredential();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveBrowserCredential = async (username: string, secret: string, displayName?: string) => {
    try {
      const PasswordCred = (window as any).PasswordCredential;
      if (PasswordCred && navigator.credentials?.store) {
        const cred = new PasswordCred({
          id: username,
          name: displayName || username,
          password: secret,
        });
        await navigator.credentials.store(cred);
      }
    } catch {
      // Ignore if browser or iframe policy disallows Credential Management API
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanReg = regNumber.trim();
    const MAX_ATTEMPTS = 5;
    const LOCKOUT_DURATION = 15 * 60 * 1000;
    const lockoutKey = `lockout_${cleanReg}`;
    const attemptsKey = `attempts_${cleanReg}`;
    const lockoutTime = localStorage.getItem(lockoutKey);

    if (lockoutTime && Date.now() < parseInt(lockoutTime)) {
      const minutesLeft = Math.ceil((parseInt(lockoutTime) - Date.now()) / 60000);
      setError(`Account locked. Try again in ${minutesLeft} minute(s).`);
      return;
    }

    localStorage.removeItem('jirvi_saved_password');
    if (rememberMe) {
      localStorage.setItem('jirvi_saved_reg', cleanReg);
    } else {
      localStorage.removeItem('jirvi_saved_reg');
    }

    if (cleanReg.toUpperCase() === 'REG-ADMIN-2026') {
      const isValidAdmin = await verifyAdminPassword(password);
      if (isValidAdmin) {
        sessionStorage.clear();
        sessionStorage.setItem('jirvi_role', 'admin');
        localStorage.removeItem(attemptsKey);
        localStorage.removeItem(lockoutKey);
        if (rememberMe) {
          localStorage.setItem('jirvi_remember_me', 'true');
          localStorage.setItem('jirvi_role', 'admin');
          await saveBrowserCredential('REG-ADMIN-2026', password, 'Administrator');
        } else {
          localStorage.removeItem('jirvi_remember_me');
          localStorage.removeItem('jirvi_role');
        }
        setRole('admin');
        logActivity('Login', 'Admin logged into the system', 'admin', 'admin');
        return;
      } else {
        const attempts = parseInt(localStorage.getItem(attemptsKey) || '0') + 1;
        if (attempts >= MAX_ATTEMPTS) {
          localStorage.setItem(lockoutKey, (Date.now() + LOCKOUT_DURATION).toString());
          localStorage.removeItem(attemptsKey);
          setError('Account locked. Try again in 15 minutes.');
        } else {
          localStorage.setItem(attemptsKey, attempts.toString());
          setError(`Invalid admin credentials. (${MAX_ATTEMPTS - attempts} attempts left)`);
        }
        return;
      }
    }

    if (!isSupabaseConfigured) {
      setError('Database is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
      return;
    }

    setLoading(true);
    try {
      let docSnap = null;
      let roleToSet = 'student';
      
      if (cleanReg.toUpperCase().startsWith('TEA-')) {
        docSnap = await authenticateTeacher(cleanReg, password);
        roleToSet = 'teacher';
      } else {
        docSnap = await authenticateStudent(cleanReg, password);
      }
      
      if (!docSnap) {
        const attempts = parseInt(localStorage.getItem(attemptsKey) || '0') + 1;
        if (attempts >= MAX_ATTEMPTS) {
          localStorage.setItem(lockoutKey, (Date.now() + LOCKOUT_DURATION).toString());
          localStorage.removeItem(attemptsKey);
          setError('Account locked. Try again in 15 minutes.');
        } else {
          localStorage.setItem(attemptsKey, attempts.toString());
          setError(`Invalid credentials. (${MAX_ATTEMPTS - attempts} attempts left)`);
        }
        setLoading(false);
        return;
      } else {
        const userData = docSnap.data();
        const canonicalReg = userData.regNumber || cleanReg;
        sessionStorage.clear();
        sessionStorage.setItem('jirvi_student_reg', canonicalReg);
        sessionStorage.setItem('jirvi_student_id', docSnap.id);
        sessionStorage.setItem('jirvi_role', roleToSet);
        localStorage.removeItem(attemptsKey);
        localStorage.removeItem(lockoutKey);
        
        if (rememberMe) {
          localStorage.setItem('jirvi_remember_me', 'true');
          localStorage.setItem('jirvi_student_reg', canonicalReg);
          localStorage.setItem('jirvi_student_id', docSnap.id);
          localStorage.setItem('jirvi_role', roleToSet);
          await saveBrowserCredential(canonicalReg, password, userData.fullName);
        } else {
          localStorage.removeItem('jirvi_remember_me');
          localStorage.removeItem('jirvi_student_reg');
          localStorage.removeItem('jirvi_student_id');
          localStorage.removeItem('jirvi_role');
        }
        logActivity('Login', `${roleToSet === 'teacher' ? 'Teacher' : 'Student'} ${userData.fullName} logged in.`, canonicalReg, roleToSet);
        setRole(roleToSet);
      }
    } catch (err: any) {
      console.error(err);
      setError(err?.message ? `Login error: ${err.message}` : 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-[var(--bg-app)]">
      {/* Decorative abstract elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen" />
        <div className="absolute top-40 -left-40 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen" />
        <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen" />
      </div>
      
      <div className="absolute top-6 right-6 z-50 flex items-center gap-2.5">
        <PWAInstallButton />
        <ThemeToggle />
      </div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-[1000px] bg-[var(--bg-card)] rounded-3xl shadow-2xl flex flex-col md:flex-row overflow-hidden border border-[var(--border-subtle)] relative z-10"
      >
        {/* Left Side: Branding & Info */}
        <div className="hidden md:flex md:w-1/2 p-12 flex-col justify-between relative overflow-hidden text-white bg-slate-900">
          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${loginCover})` }}></div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
          
          <div className="relative z-10 pt-12">
            
            <h1 className="text-4xl lg:text-5xl font-bold leading-tight mb-6">
              Unlock Your <br/>
              <span className="text-blue-200">Learning Potential</span>
            </h1>
            <p className="text-blue-100/80 text-lg max-w-sm">
              The premium e-learning platform designed to help you achieve academic excellence through interactive and personalized education.
            </p>
          </div>
          
          <div className="relative z-10">
            <div className="flex -space-x-4">
              <img className="w-10 h-10 rounded-full border-2 border-indigo-700" src="https://i.pravatar.cc/100?img=1" alt="Avatar" />
              <img className="w-10 h-10 rounded-full border-2 border-indigo-700" src="https://i.pravatar.cc/100?img=2" alt="Avatar" />
              <img className="w-10 h-10 rounded-full border-2 border-indigo-700" src="https://i.pravatar.cc/100?img=3" alt="Avatar" />
              <div className="w-10 h-10 rounded-full border-2 border-indigo-700 bg-white/20 backdrop-blur-md flex items-center justify-center text-xs font-bold">+2k</div>
            </div>
            <p className="mt-3 text-sm text-blue-100 font-medium">Join over 2,000+ students worldwide</p>
          </div>
        </div>

        {/* Right Side: Login Form */}
        <div className="w-full md:w-1/2 p-8 sm:p-12 lg:p-16 flex flex-col justify-center bg-[var(--bg-card)]">
          <div className="flex flex-col items-center justify-center mb-10 text-center">
            <img
              src="/pwa-192x192.png"
              alt="JIRVI EDU"
              className="w-16 h-16 rounded-2xl object-cover shadow-xl mb-5 border border-[var(--border-subtle)] bg-white"
            />
            <span className="text-3xl font-extrabold tracking-tight text-[var(--text-main)] mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-600">JIRVI EDU</span>
            <h2 className="text-3xl font-bold text-[var(--text-main)] mb-2">Welcome Back</h2>
            <p className="text-muted">Please sign in to your account</p>
          </div>

          <form method="post" autoComplete="on" className="space-y-5" onSubmit={handleSubmit}>
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-sm text-red-600 dark:text-red-400 flex items-start"
                >
                  <AlertCircle className="w-5 h-5 mr-3 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="space-y-1">
              <label htmlFor="regNumber" className="block text-sm font-semibold text-[var(--text-main)]">
                Registration Number
              </label>
              <div className="relative">
                <input
                  id="regNumber"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={regNumber}
                  onChange={(e) => setRegNumber(e.target.value)}
                  className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 placeholder:text-muted focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 text-[var(--text-main)] bg-[var(--bg-app)] transition-all"
                  placeholder="REG-XXXX-XXXX"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="password" className="block text-sm font-semibold text-[var(--text-main)]">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 pr-12 placeholder:text-muted focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 text-[var(--text-main)] bg-[var(--bg-app)] transition-all"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-muted hover:text-[var(--text-main)] transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            
            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 cursor-pointer group">
                <div className="relative flex items-center justify-center w-5 h-5">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="peer sr-only"
                  />
                  <div className="w-5 h-5 border-2 border-[var(--border-strong)] rounded flex items-center justify-center bg-[var(--bg-app)] peer-checked:bg-blue-600 peer-checked:border-blue-600 transition-colors">
                    <motion.svg 
                      initial={false}
                      animate={rememberMe ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.5 }}
                      className="w-3.5 h-3.5 text-white" 
                      fill="none" 
                      viewBox="0 0 24 24" 
                      stroke="currentColor" 
                      strokeWidth={3}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </motion.svg>
                  </div>
                </div>
                <span className="text-sm font-medium text-[var(--text-main)] group-hover:text-blue-600 transition-colors">Remember me</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetReg(regNumber.trim());
                  setResetEmail('');
                  setForgotModalOpen(true);
                }}
                className="text-sm font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="relative w-full flex justify-center py-3.5 px-4 rounded-xl border border-transparent bg-blue-600 text-sm font-bold text-white shadow-lg shadow-blue-600/30 hover:bg-blue-700 hover:shadow-blue-600/40 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-[var(--bg-card)] transition-all disabled:opacity-70 disabled:cursor-not-allowed mt-8 overflow-hidden group"
            >
              <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]"></div>
              {loading ? (
                <span className="flex items-center">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Authenticating...
                </span>
              ) : (
                <span className="flex items-center">
                  Sign In <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                </span>
              )}
            </button>
          </form>
          
          <div className="mt-8 text-center text-sm text-muted">
            <p>Access restricted to authorized students.</p>
          </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {forgotModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
            onClick={() => setForgotModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between">
                <h3 className="text-lg font-bold text-[var(--text-main)] flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-blue-500" />
                  Password Reset Request
                </h3>
                <button
                  type="button"
                  onClick={() => setForgotModalOpen(false)}
                  className="p-1.5 rounded-lg text-muted hover:text-[var(--text-main)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanId = resetReg.trim();
                  if (!cleanId) return;
                  setResetSending(true);
                  try {
                    if (isSupabaseConfigured) {
                      const notifId = `reset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                      await setDoc(doc(db, 'notifications', notifId), {
                        userId: 'admin',
                        title: 'Password Reset Requested',
                        message: `Account "${cleanId}" requested a password reset.${resetEmail.trim() ? ` Contact email: ${resetEmail.trim()}` : ''}`,
                        read: false,
                        createdAt: Date.now(),
                      });
                    }
                    toast.success('If your registration number is registered, a reset request has been sent to the administrator.');
                    setForgotModalOpen(false);
                  } catch {
                    toast.error('Unable to submit reset request right now. Please contact your institution administrator.');
                  } finally {
                    setResetSending(false);
                  }
                }}
                className="p-6 space-y-4"
              >
                <p className="text-sm text-muted leading-relaxed">
                  Enter your registration number below to notify an administrator to reset your password. Once signed in, you can also update your password anytime from <strong>Settings</strong>.
                </p>
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[var(--text-main)]">
                    Registration Number
                  </label>
                  <input
                    type="text"
                    required
                    value={resetReg}
                    onChange={(e) => setResetReg(e.target.value)}
                    placeholder="REG-XXXX-XXXX or TEA-XXXX-XXXX"
                    className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm text-[var(--text-main)] bg-[var(--bg-app)] focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[var(--text-main)]">
                    Contact Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm text-[var(--text-main)] bg-[var(--bg-app)] focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setForgotModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[var(--border-strong)] text-sm font-semibold text-[var(--text-main)] hover:bg-[var(--bg-app)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetSending || !resetReg.trim()}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {resetSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Send Request
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
