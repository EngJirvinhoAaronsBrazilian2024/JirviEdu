import React, { useState, useEffect, useMemo } from 'react';
import { db, collection, doc, getDoc, getDocs, mutationEmitter } from '../../lib/db';
import { Module } from '../../types';
import {
  AttendanceSession,
  AttendanceStatus,
  fetchAllAttendanceSessions,
  saveAttendanceSession,
} from '../../lib/academicRecords';
import {
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';
import { getOfflineCache, setOfflineCache } from '../../lib/offlineCache';

interface CachedAttendanceData {
  modules: Module[];
  sessions: AttendanceSession[];
}

export default function StudentAttendance({ studentId }: { studentId: string }) {
  const { toast } = useUI();
  const [modules, setModules] = useState<Module[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [isUsingCache, setIsUsingCache] = useState(false);

  const [checkInInput, setCheckInInput] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  const loadData = async () => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    const cacheKey = `attendance_${studentId}`;
    const cached = getOfflineCache<CachedAttendanceData>(cacheKey);
    if (cached?.data) {
      setModules(cached.data.modules || []);
      setSessions(cached.data.sessions || []);
      setCachedAt(cached.updatedAt);
      setLoading(false);
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine && cached?.data) {
      setIsUsingCache(true);
      return;
    }

    try {
      const modsSnap = await getDocs(collection(db, 'modules'));
      const allMods = modsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Module));
      const enrolledMods = (
        await Promise.all(
          allMods.map(async (m) => {
            const snap = await getDoc(doc(db, `modules/${m.id}/enrollments`, studentId));
            return snap.exists() ? m : null;
          })
        )
      ).filter(Boolean) as Module[];

      const enrolledIds = new Set(enrolledMods.map((m) => m.id));
      const allSessions = await fetchAllAttendanceSessions();
      const mySessions = allSessions.filter((s) => enrolledIds.has(s.moduleId));

      setModules(enrolledMods);
      setSessions(mySessions);
      const savedAt = setOfflineCache(cacheKey, { modules: enrolledMods, sessions: mySessions });
      setCachedAt(savedAt);
      setIsUsingCache(false);
    } catch (err) {
      console.error(err);
      if (cached?.data) setIsUsingCache(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const unsub = mutationEmitter.subscribe(loadData);
    return () => {
      unsub();
    };
  }, [studentId]);

  const handleSelfCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = checkInInput.trim().toUpperCase();
    if (!code || !studentId) return;

    setCheckingIn(true);
    try {
      const enrolledIds = new Set(modules.map((m) => m.id));
      const freshSessions = await fetchAllAttendanceSessions();
      const now = Date.now();

      const matching = freshSessions.find(
        (s) =>
          enrolledIds.has(s.moduleId) &&
          s.checkInCode &&
          s.checkInCode.toUpperCase() === code &&
          (!s.codeExpiresAt || s.codeExpiresAt > now)
      );

      if (!matching) {
        toast.error('Invalid or expired check-in code for your enrolled modules.');
        return;
      }

      if (matching.records[studentId] === 'present') {
        toast.info('You are already marked Present for this session.');
        setCheckInInput('');
        return;
      }

      const updatedRecords: Record<string, AttendanceStatus> = {
        ...matching.records,
        [studentId]: 'present',
      };
      await saveAttendanceSession(
        matching.id,
        matching.moduleId,
        {
          sessionDate: matching.sessionDate,
          topic: matching.topic,
          lectureId: matching.lectureId,
          checkInCode: matching.checkInCode,
          codeExpiresAt: matching.codeExpiresAt,
          records: updatedRecords,
          updatedAt: Date.now(),
        },
        matching.createdAt
      );

      setCheckInInput('');
      toast.success(`Checked in for "${matching.topic}"!`);
      await loadData();
    } catch (err) {
      console.error(err);
      toast.error('Check-in failed. Please try again.');
    } finally {
      setCheckingIn(false);
    }
  };

  const stats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    sessions.forEach((s) => {
      const status = s.records[studentId] || 'absent';
      if (status === 'present') present++;
      else if (status === 'late') late++;
      else absent++;
    });
    const total = sessions.length;
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { present, late, absent, total, rate };
  }, [sessions, studentId]);

  const moduleBreakdown = useMemo(() => {
    return modules.map((m) => {
      const modSessions = sessions.filter((s) => s.moduleId === m.id);
      const attended = modSessions.filter((s) => {
        const st = s.records[studentId];
        return st === 'present' || st === 'late';
      }).length;
      const pct = modSessions.length > 0 ? Math.round((attended / modSessions.length) * 100) : 0;
      return { module: m, total: modSessions.length, attended, pct };
    });
  }, [modules, sessions, studentId]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <CalendarCheck className="w-8 h-8 text-emerald-500" />
            My Attendance
          </h1>
          <p className="mt-2 text-muted font-medium">
            Check in to live classes with your session code and review your attendance history.
          </p>
        </div>
        {isUsingCache && cachedAt && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold w-fit">
            <WifiOff className="w-3.5 h-3.5" />
            Offline copy • {new Date(cachedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      {/* Live Self Check-In Banner */}
      <form
        onSubmit={handleSelfCheckIn}
        className="premium-card p-6 md:p-7 border-l-4 border-l-emerald-500 flex flex-col md:flex-row md:items-center justify-between gap-5"
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--text-main)]">Live Class Check-In</h2>
            <p className="text-sm text-muted mt-0.5">
              Enter the 6-character code shared by your instructor during a session to mark yourself present.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <input
            type="text"
            maxLength={10}
            value={checkInInput}
            onChange={(e) => setCheckInInput(e.target.value.toUpperCase())}
            placeholder="CODE (e.g. A7K9M2)"
            className="flex-1 md:w-48 px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)] font-mono font-bold tracking-widest uppercase text-sm focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={checkingIn || !checkInInput.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {checkingIn && <Loader2 className="w-4 h-4 animate-spin" />}
            Check In
          </button>
        </div>
      </form>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Attendance Rate</p>
          <p className="text-3xl font-extrabold text-[var(--text-main)] mt-1">
            {stats.total > 0 ? `${stats.rate}%` : '—'}
          </p>
        </div>
        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Present</p>
          <p className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{stats.present}</p>
        </div>
        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Late</p>
          <p className="text-3xl font-extrabold text-amber-500 mt-1">{stats.late}</p>
        </div>
        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Absent</p>
          <p className="text-3xl font-extrabold text-red-500 mt-1">{stats.absent}</p>
        </div>
      </div>

      {/* Per-Module Breakdown */}
      {moduleBreakdown.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {moduleBreakdown.map(({ module, total, attended, pct }) => (
            <div key={module.id} className="premium-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase">{module.code}</p>
                    <p className="text-sm font-bold text-[var(--text-main)] truncate">{module.name}</p>
                  </div>
                </div>
                <span className="text-sm font-extrabold text-[var(--text-main)]">
                  {total > 0 ? `${pct}%` : '—'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--bg-app)] overflow-hidden">
                <div
                  className={clsx(
                    'h-full rounded-full transition-all',
                    pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-500'
                  )}
                  style={{ width: `${total > 0 ? pct : 0}%` }}
                />
              </div>
              <p className="text-xs text-muted font-medium">
                {attended} of {total} recorded {total === 1 ? 'session' : 'sessions'} attended
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Session History */}
      <div className="premium-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]">
          <h3 className="text-base font-bold text-[var(--text-main)]">Session Log</h3>
        </div>
        {loading ? (
          <TableSkeleton rows={4} />
        ) : sessions.length === 0 ? (
          <div className="p-12 text-center text-muted text-sm">
            No attendance sessions have been recorded for your enrolled modules yet.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {sessions.map((s) => {
              const mod = modules.find((m) => m.id === s.moduleId);
              const status = s.records[studentId] || 'absent';
              return (
                <div
                  key={s.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[var(--bg-app)] transition-colors"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--text-main)]">{s.topic}</p>
                    <p className="text-xs text-muted font-medium mt-0.5">
                      {mod ? `${mod.code} - ${mod.name}` : 'Module'} • {s.sessionDate}
                    </p>
                  </div>
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold uppercase w-fit border',
                      status === 'present'
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                        : status === 'late'
                        ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/20'
                        : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/20'
                    )}
                  >
                    {status === 'present' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : status === 'late' ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
