import React, { useEffect, useMemo, useState } from 'react';
import { db, collection, getDocs, mutationEmitter } from '../../lib/db';
import { Module } from '../../types';
import {
  MessageSquare,
  Send,
  CheckCircle2,
  Clock,
  MessageCircle,
  Search,
  Loader2,
  Inbox,
  Trash2,
} from 'lucide-react';
import clsx from 'clsx';
import {
  QaThread,
  QaThreadStatus,
  fetchModuleQaThreads,
  replyToQaThread,
  updateQaThreadStatus,
  deleteQaThread,
} from '../../lib/academicRecords';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

interface InstructorQAProps {
  assignedModules?: string[];
  responderId: string;
  responderName: string;
  responderRole: 'teacher' | 'admin';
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
      Needs Reply
    </span>
  );
}

export default function InstructorQA({
  assignedModules,
  responderId,
  responderName,
  responderRole,
}: InstructorQAProps) {
  const { toast, confirm } = useUI();
  const [modules, setModules] = useState<Module[]>([]);
  const [threads, setThreads] = useState<QaThread[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedModuleFilter, setSelectedModuleFilter] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | QaThreadStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadData = async () => {
      try {
        const [modsSnap, modThreads] = await Promise.all([
          getDocs(collection(db, 'modules')),
          fetchModuleQaThreads(assignedModules),
        ]);
        if (!mounted) return;
        let mods = modsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as Module));
        if (assignedModules) {
          const allowed = new Set(assignedModules);
          mods = mods.filter((m) => allowed.has(m.id));
        }
        setModules(mods);
        setThreads(modThreads);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadData();
    const unsub = mutationEmitter.subscribe(loadData);
    return () => {
      mounted = false;
      unsub();
    };
  }, [assignedModules]);

  const filteredThreads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return threads.filter((t) => {
      const mod = modules.find((m) => m.id === t.moduleId);
      const matchesMod = selectedModuleFilter === 'all' || t.moduleId === selectedModuleFilter;
      const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
      const matchesQuery =
        !q ||
        t.subject.toLowerCase().includes(q) ||
        t.question.toLowerCase().includes(q) ||
        t.studentName.toLowerCase().includes(q) ||
        t.studentRegNumber.toLowerCase().includes(q) ||
        (mod?.code || '').toLowerCase().includes(q);
      return matchesMod && matchesStatus && matchesQuery;
    });
  }, [threads, modules, selectedModuleFilter, filterStatus, searchTerm]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || filteredThreads[0] || null,
    [threads, filteredThreads, activeThreadId]
  );

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyDraft.trim()) return;

    setSending(true);
    try {
      const mod = modules.find((m) => m.id === activeThread.moduleId);
      const updated = await replyToQaThread(
        activeThread,
        mod?.code || 'MODULE',
        {
          authorId: responderId,
          authorName: responderName,
          authorRole: responderRole,
          message: replyDraft.trim(),
        },
        'answered',
        [activeThread.studentId]
      );
      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setReplyDraft('');
      toast.success(`Reply sent to ${activeThread.studentName}.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleResolved = async (thread: QaThread) => {
    const nextStatus: QaThreadStatus = thread.status === 'resolved' ? 'answered' : 'resolved';
    try {
      const updated = await updateQaThreadStatus(thread, nextStatus);
      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success(nextStatus === 'resolved' ? 'Marked as resolved.' : 'Reopened thread.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status.');
    }
  };

  const handleDeleteThread = async (thread: QaThread) => {
    const ok = await confirm({
      title: 'Delete Q&A Thread',
      message: `Permanently delete "${thread.subject}" from ${thread.studentName}?`,
      confirmText: 'Delete Thread',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteQaThread(thread.id);
      setThreads((prev) => prev.filter((t) => t.id !== thread.id));
      if (activeThreadId === thread.id) setActiveThreadId(null);
      toast.success('Q&A thread deleted.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete Q&A thread.');
    }
  };

  const openCount = threads.filter((t) => t.status === 'open').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <MessageSquare className="w-8 h-8 text-indigo-600 dark:text-indigo-400 shrink-0" />
            Student Q&amp;A Inbox
          </h1>
          <p className="mt-2 text-muted font-medium">
            Review student questions for your modules and reply directly inside the portal.
          </p>
        </div>
        <div className="text-sm font-bold text-muted tabular-nums">
          {openCount} awaiting reply · {threads.length} total
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-x-auto">
          {(
            [
              { id: 'all', label: `All (${threads.length})` },
              { id: 'open', label: `Needs Reply (${openCount})` },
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
                  ? 'bg-indigo-600 text-white'
                  : 'text-muted hover:text-[var(--text-main)]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedModuleFilter}
            onChange={(e) => setSelectedModuleFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 bg-[var(--bg-card)] text-sm font-semibold text-[var(--text-main)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Modules</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student or topic..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : filteredThreads.length === 0 ? (
        <div className="premium-card p-12 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center">
            <Inbox className="w-7 h-7 text-muted opacity-60" />
          </div>
          <h3 className="text-lg font-bold text-[var(--text-main)]">No Student Questions</h3>
          <p className="text-sm text-muted mt-1 max-w-md mx-auto">
            {threads.length === 0
              ? 'When students ask questions about your modules, their messages will appear here.'
              : 'No questions match your current filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Question Inbox List */}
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
                      ? 'bg-indigo-50/70 dark:bg-indigo-500/10'
                      : 'hover:bg-[var(--bg-app)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted mb-1">
                    <span className="truncate font-semibold">
                      {mod?.code || 'Module'} · {t.studentName}
                    </span>
                    <StatusLabel status={t.status} />
                  </div>
                  <p className="text-sm font-bold text-[var(--text-main)] truncate">{t.subject}</p>
                  <p className="text-xs text-muted line-clamp-1 mt-1">{t.question}</p>
                  <div className="flex items-center justify-between mt-2 text-[11px] text-muted tabular-nums">
                    <span className="font-mono">{t.studentRegNumber}</span>
                    <span>{new Date(t.updatedAt || t.createdAt).toLocaleDateString()}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Thread & Reply Composer */}
          <div className="lg:col-span-7 premium-card p-6 space-y-6">
            {activeThread && (() => {
              const mod = modules.find((m) => m.id === activeThread.moduleId);
              return (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted mb-1">
                        <span className="font-bold text-[var(--text-main)]">
                          {activeThread.studentName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{activeThread.studentRegNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod ? `${mod.code} — ${mod.name}` : 'Module'}</span>
                      </div>
                      <h2 className="text-xl font-bold text-[var(--text-main)]">
                        {activeThread.subject}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <StatusLabel status={activeThread.status} />
                      <button
                        type="button"
                        onClick={() => handleToggleResolved(activeThread)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] text-xs font-bold text-[var(--text-main)] hover:border-indigo-500 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {activeThread.status === 'resolved' ? 'Reopen' : 'Mark Resolved'}
                      </button>
                      {responderRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteThread(activeThread)}
                          title="Delete Q&A thread"
                          aria-label="Delete Q&A thread"
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                    <div className="p-4 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted mb-2">
                        <span className="font-bold text-[var(--text-main)]">
                          {activeThread.studentName} · Student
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
                      const isInstructor = rep.authorRole !== 'student';
                      return (
                        <div
                          key={rep.id}
                          className={clsx(
                            'p-4 rounded-xl border',
                            isInstructor
                              ? 'bg-indigo-50/60 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/25'
                              : 'bg-[var(--bg-app)] border-[var(--border-subtle)]'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-muted mb-2">
                            <span className="font-bold text-[var(--text-main)]">
                              {rep.authorName} · {isInstructor ? 'Instructor' : 'Student'}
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

                  <form
                    onSubmit={handleSendReply}
                    className="pt-4 border-t border-[var(--border-subtle)] space-y-3"
                  >
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={`Reply to ${activeThread.studentName}...`}
                      className="w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 bg-[var(--bg-app)] text-sm text-[var(--text-main)] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={sending || !replyDraft.trim()}
                        className="inline-flex items-center px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {sending ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4 mr-2" />
                        )}
                        {sending ? 'Sending...' : 'Send Reply'}
                      </button>
                    </div>
                  </form>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
