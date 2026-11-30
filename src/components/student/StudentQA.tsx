import React, { useEffect, useMemo, useState } from 'react';
import { db, collection, doc, getDoc, getDocs, mutationEmitter } from '../../lib/db';
import { Module, Student, Teacher } from '../../types';
import {
  MessageSquare,
  Send,
  CheckCircle2,
  Clock,
  MessageCircle,
  Search,
  UserCheck,
  WifiOff,
  Loader2,
  BookOpen,
} from 'lucide-react';
import clsx from 'clsx';
import {
  QaThread,
  QaThreadStatus,
  fetchStudentQaThreads,
  createQaThread,
  replyToQaThread,
  updateQaThreadStatus,
} from '../../lib/academicRecords';
import { getOfflineCache, setOfflineCache } from '../../lib/offlineCache';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

interface CachedQaBundle {
  threads: QaThread[];
  modules: Module[];
  teachersByModule: Record<string, Teacher[]>;
}

function StatusLabel({ status }: { status: QaThreadStatus }) {
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Resolved
      </span>
    );
  }
  if (status === 'answered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        Answered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      Awaiting Reply
    </span>
  );
}

export default function StudentQA({ student }: { student: Student | null }) {
  const { toast } = useUI();
  const [modules, setModules] = useState<Module[]>([]);
  const [teachersByModule, setTeachersByModule] = useState<Record<string, Teacher[]>>({});
  const [threads, setThreads] = useState<QaThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUsingCache, setIsUsingCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<number | null>(null);

  // Compose state
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [subject, setSubject] = useState('');
  const [question, setQuestion] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Thread filtering & reply state
  const [filterStatus, setFilterStatus] = useState<'all' | QaThreadStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    if (!student?.id) {
      setLoading(false);
      return;
    }

    const cacheKey = `qa_${student.id}`;
    let mounted = true;

    const cached = getOfflineCache<CachedQaBundle>(cacheKey);
    if (cached?.data) {
      setThreads(cached.data.threads || []);
      setModules(cached.data.modules || []);
      setTeachersByModule(cached.data.teachersByModule || {});
      if (cached.data.modules?.length && !selectedModuleId) {
        setSelectedModuleId(cached.data.modules[0].id);
      }
      setCachedAt(cached.updatedAt);
      setLoading(false);
    }

    const loadData = async () => {
      try {
        const [modsSnap, teachersSnap, myThreads] = await Promise.all([
          getDocs(collection(db, 'modules')),
          getDocs(collection(db, 'teachers')).catch(() => ({ docs: [] as any[] })),
          fetchStudentQaThreads(student.id),
        ]);

        if (!mounted) return;

        const allMods = modsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Module));
        const enrolledChecks = await Promise.all(
          allMods.map(async (m) => {
            const eSnap = await getDoc(doc(db, `modules/${m.id}/enrollments`, student.id));
            return eSnap.exists() ? m : null;
          })
        );
        const enrolledMods = enrolledChecks.filter(Boolean) as Module[];
        const usableMods = enrolledMods.length > 0 ? enrolledMods : allMods;

        const tMap: Record<string, Teacher[]> = {};
        teachersSnap.docs.forEach((td: any) => {
          const tData = { id: td.id, ...(td.data() as any) } as Teacher;
          (tData.assignedModules || []).forEach((mid) => {
            if (!tMap[mid]) tMap[mid] = [];
            tMap[mid].push(tData);
          });
        });

        if (!mounted) return;

        setModules(usableMods);
        setTeachersByModule(tMap);
        setThreads(myThreads);
        setSelectedModuleId((prev) => prev || usableMods[0]?.id || '');

        const savedAt = setOfflineCache<CachedQaBundle>(cacheKey, {
          threads: myThreads,
          modules: usableMods,
          teachersByModule: tMap,
        });
        setCachedAt(savedAt);
        setIsUsingCache(false);
      } catch (err) {
        console.error(err);
        if (mounted && cached?.data) {
          setIsUsingCache(true);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine && cached?.data) {
      setIsUsingCache(true);
    } else {
      loadData();
    }

    const unsub = mutationEmitter.subscribe(loadData);
    return () => {
      mounted = false;
      unsub();
    };
  }, [student?.id]);

  const selectedModule = useMemo(
    () => modules.find((m) => m.id === selectedModuleId) || null,
    [modules, selectedModuleId]
  );

  const assignedTeachers = useMemo(
    () => (selectedModuleId ? teachersByModule[selectedModuleId] || [] : []),
    [teachersByModule, selectedModuleId]
  );

  const filteredThreads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return threads.filter((t) => {
      const mod = modules.find((m) => m.id === t.moduleId);
      const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
      const matchesQuery =
        !q ||
        t.subject.toLowerCase().includes(q) ||
        t.question.toLowerCase().includes(q) ||
        (mod?.code || '').toLowerCase().includes(q) ||
        (mod?.name || '').toLowerCase().includes(q) ||
        (t.teacherName || '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [threads, modules, filterStatus, searchTerm]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || filteredThreads[0] || null,
    [threads, filteredThreads, activeThreadId]
  );

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !selectedModuleId || !subject.trim() || !question.trim()) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('Please reconnect to the internet to send a question.');
      return;
    }

    setSubmitting(true);
    try {
      const primaryTeacher = assignedTeachers[0];
      const notifyIds = assignedTeachers.map((t) => t.id);

      const created = await createQaThread(
        selectedModuleId,
        selectedModule?.code || 'MODULE',
        {
          studentId: student.id,
          studentName: student.fullName,
          studentRegNumber: student.regNumber,
          teacherId: primaryTeacher?.id,
          teacherName:
            assignedTeachers.length > 0
              ? assignedTeachers.map((t) => t.fullName).join(', ')
              : 'Module Instructor',
          subject: subject.trim(),
          question: question.trim(),
        },
        notifyIds
      );

      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      setSubject('');
      setQuestion('');
      toast.success('Question sent to your module instructor.');
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to send question.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !activeThread || !replyDraft.trim()) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('Please reconnect to the internet to send a reply.');
      return;
    }

    setSendingReply(true);
    try {
      const mod = modules.find((m) => m.id === activeThread.moduleId);
      const targetTeachers = teachersByModule[activeThread.moduleId] || [];
      const notifyIds =
        targetTeachers.length > 0
          ? targetTeachers.map((t) => t.id)
          : activeThread.teacherId
          ? [activeThread.teacherId]
          : ['admin'];

      const updated = await replyToQaThread(
        activeThread,
        mod?.code || 'MODULE',
        {
          authorId: student.id,
          authorName: student.fullName,
          authorRole: 'student',
          message: replyDraft.trim(),
        },
        'open',
        notifyIds
      );

      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setReplyDraft('');
      toast.success('Follow-up sent.');
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to send follow-up.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleMarkResolved = async (thread: QaThread) => {
    try {
      const updated = await updateQaThreadStatus(thread, 'resolved');
      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success('Conversation marked as resolved.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <MessageSquare className="w-8 h-8 text-blue-600 dark:text-blue-400 shrink-0" />
            Ask Instructor
          </h1>
          <p className="mt-2 text-muted font-medium">
            Send questions directly to your module's assigned teacher and track replies here.
          </p>
        </div>
        {isUsingCache && cachedAt && (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
            <WifiOff className="w-4 h-4" />
            Offline copy · {new Date(cachedAt).toLocaleDateString()}
          </div>
        )}
      </div>

      {/* Ask New Question Card */}
      <form onSubmit={handleCreateQuestion} className="premium-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-lg font-bold text-[var(--text-main)]">New Question</h2>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <UserCheck className="w-4 h-4 text-blue-500 shrink-0" />
            <span>
              Recipient:{' '}
              <strong className="text-[var(--text-main)]">
                {assignedTeachers.length > 0
                  ? assignedTeachers.map((t) => t.fullName).join(', ')
                  : 'Department Academic Desk'}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[var(--text-main)]">Module</label>
            <select
              required
              value={selectedModuleId}
              onChange={(e) => setSelectedModuleId(e.target.value)}
              className="block w-full rounded-xl border border-[var(--border-strong)] px-3.5 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {modules.length === 0 && <option value="">No modules available</option>}
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[var(--text-main)]">
              Topic / Subject
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Clarification on Week 4 Assignment"
              className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-semibold text-[var(--text-main)]">
            Your Question
          </label>
          <textarea
            required
            rows={3}
            maxLength={2000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Describe what you need help with so your instructor can give a clear answer..."
            className="block w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 bg-[var(--bg-app)] text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || modules.length === 0 || !subject.trim() || !question.trim()}
            className="inline-flex items-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm shadow-sm transition-all whitespace-nowrap cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Send className="w-4 h-4 mr-2" />
            )}
            {submitting ? 'Sending...' : 'Send Question'}
          </button>
        </div>
      </form>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-x-auto">
          {(
            [
              { id: 'all', label: `All (${threads.length})` },
              { id: 'open', label: `Open (${threads.filter((t) => t.status === 'open').length})` },
              {
                id: 'answered',
                label: `Answered (${threads.filter((t) => t.status === 'answered').length})`,
              },
              {
                id: 'resolved',
                label: `Resolved (${threads.filter((t) => t.status === 'resolved').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={clsx(
                'px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                filterStatus === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-muted hover:text-[var(--text-main)]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search questions or modules..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Conversations Grid */}
      {loading ? (
        <TableSkeleton rows={4} />
      ) : filteredThreads.length === 0 ? (
        <div className="premium-card p-12 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center">
            <BookOpen className="w-7 h-7 text-muted opacity-60" />
          </div>
          <h3 className="text-lg font-bold text-[var(--text-main)]">No Questions Yet</h3>
          <p className="text-sm text-muted mt-1 max-w-md mx-auto">
            {threads.length === 0
              ? 'Ask your first module question above and your instructor’s replies will appear here.'
              : 'No conversations match your current filter or search.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Thread List */}
          <div className="lg:col-span-5 premium-card overflow-hidden divide-y divide-[var(--border-subtle)]">
            {filteredThreads.map((t) => {
              const mod = modules.find((m) => m.id === t.moduleId);
              const selected = activeThread?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveThreadId(t.id)}
                  className={clsx(
                    'w-full p-4 text-left transition-colors cursor-pointer block',
                    selected
                      ? 'bg-blue-50/70 dark:bg-blue-500/10'
                      : 'hover:bg-[var(--bg-app)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted mb-1">
                    <span className="truncate font-semibold">
                      {mod?.code || 'Module'} · {t.teacherName || 'Instructor'}
                    </span>
                    <StatusLabel status={t.status} />
                  </div>
                  <p className="text-sm font-bold text-[var(--text-main)] truncate">{t.subject}</p>
                  <p className="text-xs text-muted line-clamp-1 mt-1">{t.question}</p>
                  <div className="flex items-center justify-between mt-2 text-[11px] text-muted tabular-nums">
                    <span>{t.replies.length} {t.replies.length === 1 ? 'reply' : 'replies'}</span>
                    <span>{new Date(t.updatedAt || t.createdAt).toLocaleDateString()}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Thread Detail */}
          <div className="lg:col-span-7 premium-card p-6 space-y-6">
            {activeThread && (() => {
              const mod = modules.find((m) => m.id === activeThread.moduleId);
              return (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted mb-1">
                        <span className="font-bold text-[var(--text-main)]">
                          {mod ? `${mod.code} — ${mod.name}` : 'Module'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>To: {activeThread.teacherName || 'Instructor'}</span>
                      </div>
                      <h2 className="text-xl font-bold text-[var(--text-main)]">
                        {activeThread.subject}
                      </h2>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <StatusLabel status={activeThread.status} />
                      {activeThread.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => handleMarkResolved(activeThread)}
                          className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] text-xs font-bold text-[var(--text-main)] hover:border-emerald-500 hover:text-emerald-600 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Conversation Messages */}
                  <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                    {/* Original Question */}
                    <div className="p-4 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted mb-2">
                        <span className="font-bold text-[var(--text-main)]">
                          {activeThread.studentName} (You)
                        </span>
                        <span className="tabular-nums">
                          {new Date(activeThread.createdAt).toLocaleString([], {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--text-main)] whitespace-pre-wrap leading-relaxed">
                        {activeThread.question}
                      </p>
                    </div>

                    {activeThread.replies.map((rep) => {
                      const isStudent = rep.authorRole === 'student';
                      return (
                        <div
                          key={rep.id}
                          className={clsx(
                            'p-4 rounded-xl border',
                            isStudent
                              ? 'bg-[var(--bg-app)] border-[var(--border-subtle)]'
                              : 'bg-blue-50/60 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/25'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-muted mb-2">
                            <span className="font-bold text-[var(--text-main)]">
                              {isStudent ? `${rep.authorName} (You)` : `${rep.authorName} · Instructor`}
                            </span>
                            <span className="tabular-nums">
                              {new Date(rep.createdAt).toLocaleString([], {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}
                            </span>
                          </div>
                          <p className="text-sm text-[var(--text-main)] whitespace-pre-wrap leading-relaxed">
                            {rep.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Follow-up Reply Form */}
                  {activeThread.status !== 'resolved' ? (
                    <form
                      onSubmit={handleSendFollowUp}
                      className="pt-4 border-t border-[var(--border-subtle)] space-y-3"
                    >
                      <textarea
                        rows={2}
                        maxLength={1500}
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Write a follow-up message..."
                        className="w-full rounded-xl border border-[var(--border-strong)] px-4 py-2.5 bg-[var(--bg-app)] text-sm text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={sendingReply || !replyDraft.trim()}
                          className="inline-flex items-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {sendingReply ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Send Follow-up
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="pt-4 border-t border-[var(--border-subtle)] text-xs text-muted flex items-center justify-between">
                      <span>This conversation has been marked as resolved.</span>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
