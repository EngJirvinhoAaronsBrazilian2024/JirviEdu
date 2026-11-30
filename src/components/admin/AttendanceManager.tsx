import React, { useState, useEffect, useMemo } from 'react';
import {
  db,
  collection,
  query,
  onSnapshot,
  getDocs,
  doc,
  getDoc,
} from '../../lib/db';
import { Module, Student } from '../../types';
import {
  AttendanceSession,
  AttendanceStatus,
  fetchModuleAttendanceSessions,
  saveAttendanceSession,
  deleteAttendanceSession,
  generateCheckInCode,
  downloadSafeCSV,
} from '../../lib/academicRecords';
import {
  BookOpen,
  CalendarCheck,
  Check,
  Clock,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import clsx from 'clsx';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

export default function AttendanceManager({ assignedModules }: { assignedModules?: string[] }) {
  const { toast, confirm } = useUI();
  const [modules, setModules] = useState<Module[]>([]);
  const [selectedModule, setSelectedModule] = useState('');
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [students, setStudents] = useState<Student[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [showAllStudents, setShowAllStudents] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // New session form
  const [isCreating, setIsCreating] = useState(false);
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newTopic, setNewTopic] = useState('');
  const [enableCodeOnCreate, setEnableCodeOnCreate] = useState(true);

  // Editable records for the active session
  const [draftRecords, setDraftRecords] = useState<Record<string, AttendanceStatus>>({});

  useEffect(() => {
    const q = query(collection(db, 'modules'));
    return onSnapshot(q, (snap) => {
      let mods = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Module));
      if (assignedModules) {
        mods = mods.filter((m) => assignedModules.includes(m.id));
      }
      setModules(mods);
    });
  }, [assignedModules]);

  useEffect(() => {
    getDocs(collection(db, 'students'))
      .then((snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as Student))
          .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
        setStudents(list);
      })
      .catch(console.error);
  }, []);

  const loadModuleContext = async (moduleId: string) => {
    if (!moduleId) {
      setSessions([]);
      setActiveSessionId('');
      setEnrolledIds(new Set());
      return;
    }
    setLoading(true);
    try {
      const [loadedSessions, enrollSnap] = await Promise.all([
        fetchModuleAttendanceSessions(moduleId),
        getDocs(collection(db, `modules/${moduleId}/enrollments`)).catch(() => ({ docs: [] as any[] })),
      ]);

      const enrolled = new Set<string>(enrollSnap.docs.map((d) => d.data()?.studentId || d.id));
      setEnrolledIds(enrolled);
      setSessions(loadedSessions);
      if (loadedSessions.length > 0) {
        setActiveSessionId(loadedSessions[0].id);
        setDraftRecords(loadedSessions[0].records || {});
      } else {
        setActiveSessionId('');
        setDraftRecords({});
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModuleContext(selectedModule);
  }, [selectedModule]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  useEffect(() => {
    if (activeSession) {
      setDraftRecords(activeSession.records || {});
    }
  }, [activeSessionId]);

  const rosterStudents = useMemo(() => {
    if (showAllStudents || enrolledIds.size === 0) return students;
    return students.filter((s) => enrolledIds.has(s.id));
  }, [students, enrolledIds, showAllStudents]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModule || !newTopic.trim() || !newDate) return;
    setSaving(true);
    try {
      const id = `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const initialRecords: Record<string, AttendanceStatus> = {};
      rosterStudents.forEach((s) => {
        initialRecords[s.id] = 'absent';
      });
      const checkInCode = enableCodeOnCreate ? generateCheckInCode() : undefined;
      const codeExpiresAt = enableCodeOnCreate ? Date.now() + 60 * 60 * 1000 : undefined;

      const payload = {
        sessionDate: newDate,
        topic: newTopic.trim(),
        checkInCode,
        codeExpiresAt,
        records: initialRecords,
        updatedAt: Date.now(),
      };
      const createdAt = Date.now();
      await saveAttendanceSession(id, selectedModule, payload, createdAt);

      const created: AttendanceSession = { id, moduleId: selectedModule, createdAt, ...payload };
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(id);
      setDraftRecords(initialRecords);
      setNewTopic('');
      setIsCreating(false);
      toast.success('Attendance session created.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to create attendance session.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRollCall = async () => {
    if (!activeSession) return;
    setSaving(true);
    try {
      const updatedPayload = {
        sessionDate: activeSession.sessionDate,
        topic: activeSession.topic,
        lectureId: activeSession.lectureId,
        checkInCode: activeSession.checkInCode,
        codeExpiresAt: activeSession.codeExpiresAt,
        records: draftRecords,
        updatedAt: Date.now(),
      };
      await saveAttendanceSession(activeSession.id, selectedModule, updatedPayload, activeSession.createdAt);
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSession.id ? { ...s, ...updatedPayload } : s))
      );
      toast.success('Attendance roll call saved.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to save roll call.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async () => {
    if (!activeSession) return;
    const code = generateCheckInCode();
    const expiresAt = Date.now() + 60 * 60 * 1000;
    try {
      const updatedPayload = {
        sessionDate: activeSession.sessionDate,
        topic: activeSession.topic,
        lectureId: activeSession.lectureId,
        checkInCode: code,
        codeExpiresAt: expiresAt,
        records: draftRecords,
        updatedAt: Date.now(),
      };
      await saveAttendanceSession(activeSession.id, selectedModule, updatedPayload, activeSession.createdAt);
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSession.id ? { ...s, ...updatedPayload } : s))
      );
      toast.success(`Check-in code "${code}" active for 60 minutes.`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate check-in code.');
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    const ok = await confirm({
      title: 'Delete Attendance Session',
      message: 'Remove this attendance session and all marked records for this date?',
      confirmText: 'Delete Session',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await deleteAttendanceSession(sessionId);
      const remaining = sessions.filter((s) => s.id !== sessionId);
      setSessions(remaining);
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining[0]?.id || '');
        setDraftRecords(remaining[0]?.records || {});
      }
      toast.success('Attendance session deleted.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete session.');
    }
  };

  const markAll = (status: AttendanceStatus) => {
    const updated = { ...draftRecords };
    rosterStudents.forEach((s) => {
      updated[s.id] = status;
    });
    setDraftRecords(updated);
  };

  const exportAttendanceCSV = () => {
    if (!selectedModule || sessions.length === 0) return;
    const mod = modules.find((m) => m.id === selectedModule);
    const headers = [
      'Reg Number',
      'Full Name',
      ...sessions.map((s) => `${s.sessionDate} (${s.topic})`),
      'Attendance %',
    ];
    const rows = rosterStudents.map((stu) => {
      let attended = 0;
      const statuses = sessions.map((s) => {
        const st = (s.id === activeSessionId ? draftRecords[stu.id] : s.records[stu.id]) || 'absent';
        if (st === 'present' || st === 'late') attended++;
        return st.toUpperCase();
      });
      const pct = sessions.length > 0 ? Math.round((attended / sessions.length) * 100) : 0;
      return [stu.regNumber, stu.fullName, ...statuses, `${pct}%`];
    });
    downloadSafeCSV(`${mod?.code || 'module'}_attendance.csv`, headers, rows);
    toast.success('Attendance CSV exported.');
  };

  const summaryCounts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    rosterStudents.forEach((s) => {
      const st = draftRecords[s.id] || 'absent';
      if (st === 'present') present++;
      else if (st === 'late') late++;
      else absent++;
    });
    return { present, late, absent };
  }, [rosterStudents, draftRecords]);

  const codeActive = Boolean(
    activeSession?.checkInCode &&
      (!activeSession.codeExpiresAt || activeSession.codeExpiresAt > Date.now())
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <CalendarCheck className="w-8 h-8 text-emerald-500" />
            Attendance Management
          </h1>
          <p className="mt-2 text-muted font-medium">
            Track class roll calls and generate timed session check-in codes.
          </p>
        </div>
        {selectedModule && sessions.length > 0 && (
          <button
            type="button"
            onClick={exportAttendanceCSV}
            className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-main)] hover:bg-[var(--bg-app)] transition-colors shadow-sm cursor-pointer w-fit"
          >
            <Download className="w-4 h-4 mr-2 text-emerald-500" />
            Export CSV
          </button>
        )}
      </div>

      <div className="premium-card p-6 md:p-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex-1 max-w-xl">
          <label className="block text-sm font-bold text-[var(--text-main)] mb-3 flex items-center">
            <BookOpen className="w-5 h-5 mr-2 text-indigo-500" />
            Select Module
          </label>
          <select
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 bg-[var(--bg-app)] text-[var(--text-main)] font-semibold shadow-sm focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all cursor-pointer"
          >
            <option value="">-- Choose a module to manage attendance --</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} - {m.name}
              </option>
            ))}
          </select>
        </div>

        {selectedModule && (
          <button
            type="button"
            onClick={() => setIsCreating((v) => !v)}
            className="inline-flex items-center px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-2" />
            {isCreating ? 'Close Form' : 'New Attendance Session'}
          </button>
        )}
      </div>

      <AnimatePresence>
        {isCreating && selectedModule && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <form onSubmit={handleCreateSession} className="premium-card p-6 md:p-8 border border-emerald-500/30 space-y-5">
              <h3 className="text-lg font-bold text-[var(--text-main)]">Create Attendance Session</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-semibold text-[var(--text-main)] mb-1.5">Session Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[var(--text-main)] mb-1.5">Topic / Lecture Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Week 4: Database Normalization"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-medium"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-sm font-semibold text-[var(--text-main)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableCodeOnCreate}
                  onChange={(e) => setEnableCodeOnCreate(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                Generate a 60-minute Student Self Check-In Code automatically
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--border-strong)] text-sm font-semibold text-[var(--text-main)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Start Session
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {selectedModule && (
        <div className="space-y-6">
          {loading ? (
            <div className="premium-card overflow-hidden">
              <TableSkeleton rows={5} />
            </div>
          ) : sessions.length === 0 ? (
            <div className="premium-card p-12 text-center">
              <CalendarCheck className="w-12 h-12 mx-auto text-muted opacity-50 mb-3" />
              <p className="text-lg font-bold text-[var(--text-main)]">No attendance sessions yet</p>
              <p className="text-sm text-muted mt-1">Click "New Attendance Session" to take roll call or share a check-in code.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Session selector sidebar */}
              <div className="lg:col-span-4 premium-card p-4 space-y-2">
                <h3 className="text-xs font-bold text-muted uppercase tracking-wider px-2 pb-2 border-b border-[var(--border-subtle)]">
                  Sessions ({sessions.length})
                </h3>
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {sessions.map((s) => {
                    const isSelected = s.id === activeSessionId;
                    const presentCount = Object.values(s.records || {}).filter((v) => v === 'present' || v === 'late').length;
                    return (
                      <div
                        key={s.id}
                        className={clsx(
                          'p-3.5 rounded-xl border transition-all flex items-start justify-between gap-2 cursor-pointer',
                          isSelected
                            ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-500/40'
                            : 'bg-[var(--bg-app)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        )}
                        onClick={() => setActiveSessionId(s.id)}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--text-main)] truncate">{s.topic}</p>
                          <p className="text-xs text-muted font-medium mt-0.5">
                            {s.sessionDate} • {presentCount} attended
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSession(s.id);
                          }}
                          className="p-1.5 text-muted hover:text-red-500 rounded-lg transition-colors shrink-0"
                          title="Delete session"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active session roll call */}
              {activeSession && (
                <div className="lg:col-span-8 space-y-5">
                  {/* Check-in code card */}
                  <div className="premium-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-l-emerald-500">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        <KeyRound className="w-4 h-4" />
                        Student Self Check-In Code
                      </div>
                      {codeActive ? (
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="text-2xl font-mono font-black tracking-widest text-[var(--text-main)] bg-[var(--bg-app)] px-3.5 py-1 rounded-xl border border-[var(--border-strong)]">
                            {activeSession.checkInCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(activeSession.checkInCode || '');
                              toast.success('Check-in code copied.');
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </button>
                          {activeSession.codeExpiresAt && (
                            <span className="text-xs text-muted flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              Expires {new Date(activeSession.codeExpiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-muted font-medium">
                          No active check-in code for this session. Generate one for students to check in.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateCode}
                      className="inline-flex items-center px-4 py-2.5 rounded-xl bg-[var(--bg-app)] border border-[var(--border-strong)] hover:border-emerald-500 text-xs font-bold text-[var(--text-main)] transition-colors cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-2 text-emerald-500" />
                      {codeActive ? 'Regenerate Code' : 'Generate Code'}
                    </button>
                  </div>

                  {/* Roster table */}
                  <div className="premium-card overflow-hidden">
                    <div className="p-5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-[var(--text-main)]">{activeSession.topic}</h3>
                        <p className="text-xs text-muted font-medium mt-0.5">
                          Present: <strong className="text-emerald-600">{summaryCounts.present}</strong> • Late:{' '}
                          <strong className="text-amber-600">{summaryCounts.late}</strong> • Absent:{' '}
                          <strong className="text-red-500">{summaryCounts.absent}</strong>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {enrolledIds.size > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowAllStudents((v) => !v)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs font-bold text-muted hover:text-[var(--text-main)]"
                          >
                            {showAllStudents ? 'Enrolled Only' : 'Show All Students'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => markAll('present')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 text-xs font-bold hover:bg-emerald-100 cursor-pointer"
                        >
                          Mark All Present
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveRollCall}
                          disabled={saving}
                          className="inline-flex items-center px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                          Save Roll Call
                        </button>
                      </div>
                    </div>

                    {rosterStudents.length === 0 ? (
                      <div className="p-10 text-center text-sm text-muted">
                        <Users className="w-10 h-10 mx-auto opacity-40 mb-2" />
                        No students found for this module.
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {rosterStudents.map((stu) => {
                          const status = draftRecords[stu.id] || 'absent';
                          return (
                            <div
                              key={stu.id}
                              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--bg-app)] transition-colors"
                            >
                              <div>
                                <p className="text-sm font-bold text-[var(--text-main)]">{stu.fullName}</p>
                                <p className="text-xs text-muted font-medium">{stu.regNumber}</p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {(['present', 'late', 'absent'] as AttendanceStatus[]).map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => setDraftRecords((prev) => ({ ...prev, [stu.id]: opt }))}
                                    className={clsx(
                                      'px-3 py-1.5 rounded-lg text-xs font-bold capitalize border transition-all cursor-pointer flex items-center gap-1',
                                      status === opt
                                        ? opt === 'present'
                                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                          : opt === 'late'
                                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                                          : 'bg-red-600 text-white border-red-600 shadow-xs'
                                        : 'bg-[var(--bg-app)] text-muted border-[var(--border-strong)] hover:text-[var(--text-main)]'
                                    )}
                                  >
                                    {status === opt && (
                                      opt === 'absent' ? <X className="w-3 h-3" /> : <Check className="w-3 h-3" />
                                    )}
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
