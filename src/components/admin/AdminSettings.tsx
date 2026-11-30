import React, { useState, useEffect, useMemo } from 'react';
import { hash } from 'bcrypt-ts';
import { db, collection, query, where, onSnapshot, getDocs, doc, setDoc, deleteDoc } from '../../lib/db';
import {
  getAdminProfile,
  saveAdminProfile,
  verifyAdminPassword,
  updateAdminPassword,
  generateSecureTempPassword,
} from '../../lib/adminAuth';
import { logActivity } from '../../lib/activity-logger';
import { Student, Teacher } from '../../types';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

interface ResetNotification {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: number;
  regNumber: string;
  contactEmail?: string;
}

function parseResetRequest(notif: any): ResetNotification {
  const msg = String(notif.message || '');
  const regMatch = msg.match(/Account\s+"([^"]+)"/i);
  const emailMatch = msg.match(/Contact email:\s*([^\s]+)/i);
  return {
    id: notif.id,
    title: notif.title,
    message: msg,
    read: Boolean(notif.read),
    createdAt: notif.createdAt || Date.now(),
    regNumber: regMatch ? regMatch[1].trim() : '',
    contactEmail: emailMatch ? emailMatch[1].trim() : undefined,
  };
}

export default function AdminSettings({
  onProfileUpdate,
}: {
  onProfileUpdate?: (profile: { fullName: string; email: string }) => void;
}) {
  const { toast, confirm } = useUI();

  // Password Reset Queue state
  const [requests, setRequests] = useState<ResetNotification[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [customPasswords, setCustomPasswords] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [issuedReset, setIssuedReset] = useState<{
    regNumber: string;
    fullName: string;
    tempPassword: string;
  } | null>(null);

  // Admin Account Settings state
  const [fullName, setFullName] = useState('Administrator');
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    getAdminProfile().then((p) => {
      setFullName(p.fullName);
      setEmail(p.email);
    });

    Promise.all([
      getDocs(collection(db, 'students')).catch(() => ({ docs: [] as any[] })),
      getDocs(collection(db, 'teachers')).catch(() => ({ docs: [] as any[] })),
    ]).then(([sSnap, tSnap]) => {
      setStudents(sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Student)));
      setTeachers(tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Teacher)));
    });

    const q = query(collection(db, 'notifications'), where('userId', '==', 'admin'));
    const unsub = onSnapshot(q, (snap) => {
      const resetItems = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((n) => n.title === 'Password Reset Requested')
        .map(parseResetRequest)
        .sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt - a.createdAt);
      setRequests(resetItems);
      setLoadingQueue(false);
    });

    return () => unsub();
  }, []);

  const findAccountByReg = (regNumber: string) => {
    if (!regNumber) return null;
    const norm = regNumber.trim().toLowerCase();
    const stu = students.find((s) => (s.regNumber || '').toLowerCase() === norm);
    if (stu) return { role: 'student' as const, record: stu };
    const tea = teachers.find((t) => (t.regNumber || '').toLowerCase() === norm);
    if (tea) return { role: 'teacher' as const, record: tea };
    return null;
  };

  const pendingCount = useMemo(() => requests.filter((r) => !r.read).length, [requests]);

  const handleApproveReset = async (req: ResetNotification) => {
    const match = findAccountByReg(req.regNumber);
    if (!match) {
      toast.error(`No student or teacher found matching "${req.regNumber}".`);
      return;
    }

    const tempPassword = (customPasswords[req.id] || '').trim() || generateSecureTempPassword(10);
    if (tempPassword.length < 6) {
      toast.error('Temporary password must be at least 6 characters.');
      return;
    }

    setProcessingId(req.id);
    try {
      const passwordHash = await hash(tempPassword, 10);
      const passTable = match.role === 'teacher' ? 'teacher_passwords' : 'student_passwords';
      await setDoc(doc(db, passTable, match.record.id), { passwordHash });

      await setDoc(
        doc(db, 'notifications', req.id),
        {
          read: true,
          message: `${req.message} [Reset processed by Admin]`,
        },
        { merge: true }
      );

      logActivity(
        'Password Reset',
        `Admin reset password for ${match.role} ${match.record.fullName} (${match.record.regNumber})`,
        'admin',
        'admin'
      );

      setIssuedReset({
        regNumber: match.record.regNumber,
        fullName: match.record.fullName,
        tempPassword,
      });
      setCustomPasswords((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      toast.success(`Password reset for ${match.record.fullName}.`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to reset user password.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleDismissRequest = async (id: string) => {
    const ok = await confirm({
      title: 'Dismiss Reset Request',
      message: 'Remove this password reset request from the queue?',
      confirmText: 'Dismiss',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'notifications', id));
      setRequests((prev) => prev.filter((r) => r.id !== id));
      toast.success('Reset request dismissed.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to dismiss request.');
    }
  };

  const handleSaveAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const wantsPasswordChange = Boolean(newPassword);

    if (wantsPasswordChange) {
      if (newPassword !== confirmPassword) {
        toast.error('New passwords do not match.');
        return;
      }
      if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        toast.error('New admin password must be at least 8 characters and include letters and numbers.');
        return;
      }
      if (!currentPassword) {
        toast.error('Enter your current admin password to set a new password.');
        return;
      }
    }

    setSavingProfile(true);
    try {
      if (wantsPasswordChange) {
        const valid = await verifyAdminPassword(currentPassword);
        if (!valid) {
          toast.error('Current admin password is incorrect.');
          setSavingProfile(false);
          return;
        }
        await updateAdminPassword(newPassword);
      }

      await saveAdminProfile(fullName, email);
      onProfileUpdate?.({ fullName: fullName.trim() || 'Administrator', email: email.trim() });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(
        wantsPasswordChange
          ? 'Admin profile and password updated.'
          : 'Admin profile updated.'
      );
    } catch (err) {
      console.error(err);
      toast.error('Failed to save admin settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
          <ShieldCheck className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          Admin Settings & Password Resets
        </h1>
        <p className="mt-2 text-muted font-medium">
          Approve user password reset requests in one click and manage your administrator credentials.
        </p>
      </div>

      {/* One-time generated password reveal banner */}
      {issuedReset && (
        <div className="premium-card p-5 border-2 border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5" />
              Temporary Password Issued for {issuedReset.fullName} ({issuedReset.regNumber})
            </p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
              Share this password securely with the user and advise them to change it in Settings after signing in. It is not stored in plaintext.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <code className="px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-emerald-300 dark:border-emerald-700 font-mono text-sm font-bold text-[var(--text-main)]">
              {issuedReset.tempPassword}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(issuedReset.tempPassword);
                toast.success('Temporary password copied.');
              }}
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              title="Copy password"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Password Reset Queue */}
      <div className="premium-card overflow-hidden">
        <div className="px-6 py-5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text-main)]">Password Reset Queue</h2>
              <p className="text-xs text-muted font-medium">
                Requests submitted from the Login "Forgot password?" dialog
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
            {pendingCount} Pending
          </span>
        </div>

        {loadingQueue ? (
          <TableSkeleton rows={3} />
        ) : requests.length === 0 ? (
          <div className="p-12 text-center text-muted text-sm">
            No password reset requests at the moment.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {requests.map((req) => {
              const match = findAccountByReg(req.regNumber);
              return (
                <div
                  key={req.id}
                  className={clsx(
                    'p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors',
                    !req.read && 'bg-amber-50/30 dark:bg-amber-500/5'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[var(--text-main)]">
                        {req.regNumber || 'Unknown ID'}
                      </span>
                      {match ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20">
                          {match.role} • {match.record.fullName}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400">
                          Not Found
                        </span>
                      )}
                      {req.read && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          Processed
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {req.contactEmail || match?.record.email ? (
                        <>Contact: {req.contactEmail || match?.record.email} • </>
                      ) : null}
                      Requested {new Date(req.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {match && (
                      <>
                        <input
                          type="text"
                          value={customPasswords[req.id] || ''}
                          onChange={(e) =>
                            setCustomPasswords((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Auto-generate or type temp password"
                          className="w-56 px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-xs text-[var(--text-main)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleApproveReset(req)}
                          disabled={processingId === req.id}
                          className="inline-flex items-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {processingId === req.id ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Reset Password
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDismissRequest(req.id)}
                      className="p-2 rounded-xl border border-[var(--border-strong)] text-muted hover:text-red-500 hover:border-red-300 transition-colors cursor-pointer"
                      title="Dismiss request"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Profile & Password Settings */}
      <form onSubmit={handleSaveAdminAccount} className="premium-card p-6 md:p-8 space-y-6">
        <h2 className="text-xl font-bold text-[var(--text-main)] flex items-center gap-2.5 border-b border-[var(--border-subtle)] pb-4">
          <Lock className="w-5 h-5 text-blue-500" />
          Administrator Account & Security
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-semibold text-[var(--text-main)] mb-1.5 flex items-center gap-1.5">
              <User className="w-4 h-4 text-muted" /> Display Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[var(--text-main)] mb-1.5 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-muted" /> Recovery / Contact Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@institution.edu"
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-medium"
            />
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--text-main)] uppercase tracking-wider">
            Change Administrator Password
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1.5">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Required to change password"
                autoComplete="current-password"
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1.5">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, letters & numbers"
                autoComplete="new-password"
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1.5">Confirm New Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                autoComplete="new-password"
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Admin Settings
          </button>
        </div>
      </form>
    </div>
  );
}
