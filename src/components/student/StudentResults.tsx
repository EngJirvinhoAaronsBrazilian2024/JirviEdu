import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../../lib/db';
import { collection, query, getDocs, doc, getDoc, mutationEmitter } from '../../lib/db';
import { Award, FileText, GraduationCap, Printer, Trophy, WifiOff, BookOpen } from 'lucide-react';
import { Module, Student } from '../../types';
import { AnimatePresence } from 'motion/react';
import clsx from 'clsx';
import StudentResultSlip, { ModuleSummarySlipRow } from './StudentResultSlip';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TableSkeleton } from '../Skeleton';
import { getOfflineCache, setOfflineCache } from '../../lib/offlineCache';
import { fetchModuleGradebook, getLetterGrade } from '../../lib/academicRecords';

interface ResultItem {
  mod: Module;
  asn: any;
  sub: any;
  isExam?: boolean;
}

interface DetailedModuleSummary extends ModuleSummarySlipRow {
  cwWeight: number;
  examWeight: number;
  examTitle: string;
  tasksCount: number;
}

interface CachedResultsBundle {
  results: ResultItem[];
  moduleSummaries: DetailedModuleSummary[];
}

function getGradeBadgeClass(letter: string) {
  if (letter === 'A') return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
  if (letter === 'B') return 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30';
  if (letter === 'C') return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30';
  if (letter === 'D') return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30';
  return 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30';
}

function deriveFallbackSummaries(items: ResultItem[]): DetailedModuleSummary[] {
  const grouped = new Map<string, { mod: Module; rows: ResultItem[] }>();
  items.forEach((r) => {
    const existing = grouped.get(r.mod.id);
    if (existing) existing.rows.push(r);
    else grouped.set(r.mod.id, { mod: r.mod, rows: [r] });
  });
  return Array.from(grouped.values()).map(({ mod, rows }) => {
    const earned = rows.reduce((acc, r) => acc + (Number(r.sub.grade) || 0), 0);
    const total = rows.reduce((acc, r) => acc + (Number(r.asn.marks) || 0), 0);
    const finalPct = total > 0 ? Math.round(((earned / total) * 100) * 10) / 10 : 0;
    const { letter, remarks, gradePoint } = getLetterGrade(finalPct);
    return {
      module: { id: mod.id, code: mod.code, name: mod.name },
      courseworkPct: finalPct,
      examPct: null,
      finalPct,
      letter,
      gradePoint,
      remarks,
      cwWeight: 100,
      examWeight: 0,
      examTitle: 'Final Exam',
      tasksCount: rows.length,
    };
  });
}

export default function StudentResults({ student }: { student: Student | null }) {
  const [results, setResults] = useState<ResultItem[]>([]);
  const [moduleSummaries, setModuleSummaries] = useState<DetailedModuleSummary[]>([]);
  const [viewMode, setViewMode] = useState<'modules' | 'tasks'>('modules');
  const [loading, setLoading] = useState(true);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [isUsingCache, setIsUsingCache] = useState(false);
  const [showSlip, setShowSlip] = useState(false);

  useEffect(() => {
    if (!student?.id) return;
    const cacheKey = `results_v2_${student.id}`;
    const legacyCacheKey = `results_${student.id}`;

    let isMounted = true;
    let isFetching = false;
    let lastHash = '';

    const cachedBundle = getOfflineCache<CachedResultsBundle>(cacheKey);
    const legacyCached = !cachedBundle ? getOfflineCache<ResultItem[]>(legacyCacheKey) : null;

    if (cachedBundle?.data) {
      setResults(cachedBundle.data.results || []);
      setModuleSummaries(cachedBundle.data.moduleSummaries || []);
      lastHash = JSON.stringify(cachedBundle.data);
      setCachedAt(cachedBundle.updatedAt);
      setLoading(false);
    } else if (legacyCached?.data) {
      const derived = deriveFallbackSummaries(legacyCached.data);
      setResults(legacyCached.data);
      setModuleSummaries(derived);
      lastHash = JSON.stringify({ results: legacyCached.data, moduleSummaries: derived });
      setCachedAt(legacyCached.updatedAt);
      setLoading(false);
    }

    const fetchResults = async () => {
      if (isFetching) return;
      isFetching = true;
      try {
        const q = query(collection(db, 'modules'));
        const snap = await getDocs(q);
        if (!isMounted) return;
        const mods = snap.docs.map(d => ({ id: d.id, ...d.data() } as Module));

        const perModuleResults = await Promise.all(mods.map(async m => {
          const [asnSnap, gb] = await Promise.all([
            getDocs(collection(db, `modules/${m.id}/assignments`)),
            fetchModuleGradebook(m.id).catch(() => null),
          ]);

          const cwSubs = (await Promise.all(asnSnap.docs.map(async asnDoc => {
            const asnData = { id: asnDoc.id, ...asnDoc.data() };
            const subDocSnap = await getDoc(doc(db, `modules/${m.id}/assignments/${asnDoc.id}/submissions`, student.id));
            if (subDocSnap.exists()) {
              const subData = subDocSnap.data() as any;
              if (subData.grade !== undefined && subData.grade !== null) {
                return { mod: m, asn: asnData, sub: subData, isExam: false } as ResultItem;
              }
            }
            return null;
          }))).filter(Boolean) as ResultItem[];

          const modItems: ResultItem[] = [...cwSubs];
          const examEntry = gb?.entries?.[student.id];
          let examPct: number | null = null;
          let manualCwPct: number | null = null;

          if (gb && examEntry && examEntry.courseworkMark !== undefined && examEntry.courseworkMark !== null) {
            const maxCw = Number(gb.maxCourseworkMarks) > 0 ? Number(gb.maxCourseworkMarks) : 100;
            const boundedCw = Math.max(0, Math.min(Number(examEntry.courseworkMark), maxCw));
            manualCwPct = Math.round(((boundedCw / maxCw) * 100) * 10) / 10;
            if (cwSubs.length === 0) {
              modItems.push({
                mod: m,
                asn: { id: `${gb.id}_cw`, title: 'Coursework Assessment', marks: maxCw },
                sub: {
                  grade: boundedCw,
                  feedback: examEntry.comment || '',
                  submittedAt: examEntry.updatedAt || gb.updatedAt || Date.now(),
                },
                isExam: false,
              });
            }
          }

          if (gb && examEntry && examEntry.examMark !== undefined && examEntry.examMark !== null) {
            const maxExam = Number(gb.maxExamMarks) > 0 ? Number(gb.maxExamMarks) : 100;
            const boundedExam = Math.max(0, Math.min(Number(examEntry.examMark), maxExam));
            examPct = Math.round(((boundedExam / maxExam) * 100) * 10) / 10;
            modItems.push({
              mod: m,
              asn: { id: gb.id, title: gb.examTitle || 'Final Exam', marks: maxExam },
              sub: {
                grade: boundedExam,
                feedback: examEntry.comment || '',
                submittedAt: examEntry.updatedAt || gb.updatedAt || Date.now(),
              },
              isExam: true,
            });
          }

          let summary: DetailedModuleSummary | null = null;
          if (modItems.length > 0) {
            const cwEarned = cwSubs.reduce((acc, r) => acc + (Number(r.sub.grade) || 0), 0);
            const cwTotal = cwSubs.reduce((acc, r) => acc + (Number(r.asn.marks) || 0), 0);
            const courseworkPct =
              manualCwPct !== null
                ? manualCwPct
                : cwTotal > 0
                ? Math.round(((cwEarned / cwTotal) * 100) * 10) / 10
                : null;

            const cwWeight = gb?.courseworkWeight ?? 40;
            const examWeight = gb?.examWeight ?? 60;

            let rawFinal = 0;
            if (courseworkPct !== null && examPct !== null) {
              const totalWeight = cwWeight + examWeight || 100;
              rawFinal = (courseworkPct * cwWeight + examPct * examWeight) / totalWeight;
            } else if (examPct !== null) {
              rawFinal = examPct;
            } else if (courseworkPct !== null) {
              rawFinal = courseworkPct;
            }

            const finalPct = Math.round(rawFinal * 10) / 10;
            const { letter, remarks, gradePoint } = getLetterGrade(finalPct);

            summary = {
              module: { id: m.id, code: m.code, name: m.name },
              courseworkPct,
              examPct,
              finalPct,
              letter,
              gradePoint,
              remarks,
              cwWeight,
              examWeight,
              examTitle: gb?.examTitle || 'Final Exam',
              tasksCount: modItems.length,
            };
          }

          return { modItems, summary };
        }));

        if (!isMounted) return;

        const sortedResults = perModuleResults
          .flatMap(r => r.modItems)
          .sort((a, b) => b.sub.submittedAt - a.sub.submittedAt);

        const summaries = perModuleResults
          .map(r => r.summary)
          .filter(Boolean) as DetailedModuleSummary[];
        summaries.sort((a, b) => a.module.code.localeCompare(b.module.code));

        const bundle: CachedResultsBundle = {
          results: sortedResults,
          moduleSummaries: summaries,
        };

        const newHash = JSON.stringify(bundle);
        if (newHash !== lastHash) {
          setResults(sortedResults);
          setModuleSummaries(summaries);
          lastHash = newHash;
        }
        const savedAt = setOfflineCache(cacheKey, bundle);
        setCachedAt(savedAt);
        setIsUsingCache(false);
      } catch (err) {
        console.error(err);
        if (isMounted && (cachedBundle?.data || legacyCached?.data)) {
          setIsUsingCache(true);
        }
      } finally {
        isFetching = false;
        if (isMounted) setLoading(false);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine && (cachedBundle?.data || legacyCached?.data)) {
      setIsUsingCache(true);
    } else {
      fetchResults();
    }
    const unsub = mutationEmitter.subscribe(fetchResults);
    return () => {
      isMounted = false;
      unsub();
    };
  }, [student?.id]);

  const handlePrint = () => {
    setShowSlip(true);
  };

  const cumulativeGpa = useMemo(() => {
    if (moduleSummaries.length === 0) return 0;
    const sum = moduleSummaries.reduce((acc, m) => acc + m.gradePoint, 0);
    return sum / moduleSummaries.length;
  }, [moduleSummaries]);

  const totalEarned = results.reduce((acc, curr) => acc + (Number(curr.sub.grade) || 0), 0);
  const totalPossible = results.reduce((acc, curr) => acc + (Number(curr.asn.marks) || 0), 0);
  const overallPercentage = useMemo(() => {
    if (moduleSummaries.length > 0) {
      const avg = moduleSummaries.reduce((acc, m) => acc + m.finalPct, 0) / moduleSummaries.length;
      return avg.toFixed(1);
    }
    return totalPossible > 0 ? ((totalEarned / totalPossible) * 100).toFixed(1) : '0.0';
  }, [moduleSummaries, totalEarned, totalPossible]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto print:m-0 print:p-0 print:max-w-none">
      <AnimatePresence>
        {showSlip && student && (
          <StudentResultSlip
            student={student}
            results={results}
            moduleSummaries={moduleSummaries}
            cumulativeGpa={cumulativeGpa}
            onClose={() => setShowSlip(false)}
          />
        )}
      </AnimatePresence>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center">
            <Trophy className="w-8 h-8 mr-3 text-amber-500" />
            Academic Results
          </h1>
          <p className="mt-2 text-muted font-medium print:hidden">View module GPA breakdowns, graded coursework, exams, and instructor feedback.</p>
        </div>
        <div className="print:hidden flex flex-wrap items-center gap-3">
          {isUsingCache && cachedAt && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold">
              <WifiOff className="w-3.5 h-3.5" />
              Offline copy • {new Date(cachedAt).toLocaleDateString()}
            </span>
          )}
          <button
            onClick={handlePrint}
            className="flex items-center justify-center px-6 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-all shadow-sm active:scale-95 font-bold text-sm"
          >
            <Printer className="w-4 h-4 mr-2" />
            View Official Result Slip
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
            <GraduationCap className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Cumulative GPA</p>
            <span className="text-2xl font-bold text-[var(--text-main)] mt-0.5">
              {cumulativeGpa.toFixed(2)} <span className="text-xs font-semibold text-muted">/ 4.00</span>
            </span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400">
            <BookOpen className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Modules Graded</p>
            <span className="text-2xl font-bold text-[var(--text-main)] mt-0.5">{moduleSummaries.length}</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
            <Trophy className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Overall Score</p>
            <span className="text-2xl font-bold text-[var(--text-main)] mt-0.5">{overallPercentage}%</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400">
            <Award className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Graded Tasks</p>
            <span className="text-2xl font-bold text-[var(--text-main)] mt-0.5">{results.length}</span>
          </div>
        </div>
      </div>

      <div className="print:hidden premium-card p-6 rounded-2xl shadow-sm mb-6">
        <h3 className="text-lg font-bold text-[var(--text-main)] mb-6 flex items-center">
          <Award className="w-5 h-5 mr-2 text-blue-500" />
          {viewMode === 'modules' ? 'Module Performance Overview' : 'Task Performance History'}
        </h3>
        <div className="h-72 w-full">
          {(viewMode === 'modules' ? moduleSummaries.length > 0 : results.length > 0) ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={
                  viewMode === 'modules'
                    ? moduleSummaries.map(m => ({
                        name: m.module.code,
                        percentage: Math.round(m.finalPct),
                      }))
                    : [...results].reverse().map(r => ({
                        name: r.asn.title,
                        module: r.mod.code,
                        percentage: Math.round((Number(r.sub.grade) / Number(r.asn.marks)) * 100) || 0,
                      }))
                }
                margin={{ top: 10, right: 10, left: -20, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                  dy={10}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                  domain={[0, 100]}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-hover)' }}
                  contentStyle={{
                    borderRadius: '0.75rem',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                  formatter={(value: number) => [`${value}%`, 'Score']}
                  labelStyle={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}
                />
                <Bar
                  dataKey="percentage"
                  fill="#3b82f6"
                  radius={[4, 4, 0, 0]}
                  barSize={40}
                  animationDuration={1000}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-[var(--text-muted)]">
              <FileText className="w-10 h-10 mb-2 opacity-50" />
              <p>No graded records to visualize.</p>
            </div>
          )}
        </div>
      </div>

      {/* View Mode Switcher */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-sm">
          <button
            type="button"
            onClick={() => setViewMode('modules')}
            className={clsx(
              'px-4 py-2 rounded-lg text-sm font-bold transition-all',
              viewMode === 'modules'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted hover:text-[var(--text-main)]'
            )}
          >
            Module GPA Breakdown ({moduleSummaries.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tasks')}
            className={clsx(
              'px-4 py-2 rounded-lg text-sm font-bold transition-all',
              viewMode === 'tasks'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted hover:text-[var(--text-main)]'
            )}
          >
            All Graded Tasks ({results.length})
          </button>
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden shadow-sm">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : viewMode === 'modules' ? (
          <>
            {/* Desktop Module GPA Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--border-subtle)]">
                <thead className="bg-[var(--bg-app)] border-b border-[var(--border-strong)]">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Module</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Coursework</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Exam</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Weighted %</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Grade</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">GPA Pts</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-card)]">
                  {moduleSummaries.map((row) => (
                    <tr key={row.module.id} className="hover:bg-[var(--bg-app)] transition-colors">
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-[var(--text-main)]">{row.module.name}</div>
                        <div className="text-xs font-semibold text-muted mt-0.5">
                          {row.module.code} • {row.cwWeight}/{row.examWeight} CW/Exam Weight
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-[var(--text-main)]">
                        {row.courseworkPct !== null ? `${row.courseworkPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-[var(--text-main)]">
                        {row.examPct !== null ? `${row.examPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-lg font-extrabold text-[var(--text-main)]">
                        {row.finalPct.toFixed(1)}%
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={clsx('inline-flex items-center justify-center px-3 py-1 rounded-lg text-xs font-extrabold border', getGradeBadgeClass(row.letter))}>
                          {row.letter}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-indigo-600 dark:text-indigo-400">
                        {row.gradePoint.toFixed(1)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-muted">
                        {row.remarks}
                      </td>
                    </tr>
                  ))}
                  {moduleSummaries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-16 text-center">
                        <div className="w-16 h-16 bg-[var(--bg-app)] rounded-full flex items-center justify-center mx-auto mb-4 border border-[var(--border-subtle)]">
                          <GraduationCap className="w-8 h-8 text-muted opacity-50" />
                        </div>
                        <h3 className="text-lg font-bold text-[var(--text-main)]">No Module Grades Yet</h3>
                        <p className="text-sm text-muted mt-1 max-w-sm mx-auto">Module GPA breakdowns appear once coursework or exam marks are recorded.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Module GPA Cards */}
            <div className="md:hidden print:hidden flex flex-col divide-y divide-[var(--border-subtle)]">
              {moduleSummaries.map((row) => (
                <div key={row.module.id} className="p-5 space-y-3 bg-[var(--bg-card)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                        {row.module.code}
                      </span>
                      <h4 className="text-sm font-bold text-[var(--text-main)] mt-0.5">{row.module.name}</h4>
                    </div>
                    <span className={clsx('inline-flex items-center px-3 py-1 rounded-lg text-xs font-extrabold border shrink-0', getGradeBadgeClass(row.letter))}>
                      {row.letter} ({row.gradePoint.toFixed(1)})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-subtle)] text-center">
                    <div className="bg-[var(--bg-app)] rounded-xl p-2">
                      <span className="block text-[10px] font-bold uppercase text-muted">Coursework</span>
                      <span className="text-sm font-bold text-[var(--text-main)]">
                        {row.courseworkPct !== null ? `${row.courseworkPct.toFixed(0)}%` : '—'}
                      </span>
                    </div>
                    <div className="bg-[var(--bg-app)] rounded-xl p-2">
                      <span className="block text-[10px] font-bold uppercase text-muted">Exam</span>
                      <span className="text-sm font-bold text-[var(--text-main)]">
                        {row.examPct !== null ? `${row.examPct.toFixed(0)}%` : '—'}
                      </span>
                    </div>
                    <div className="bg-[var(--bg-app)] rounded-xl p-2">
                      <span className="block text-[10px] font-bold uppercase text-muted">Total</span>
                      <span className="text-sm font-extrabold text-[var(--text-main)]">{row.finalPct.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-muted">
                    <span>Weights: {row.cwWeight}% CW / {row.examWeight}% Exam</span>
                    <span className="text-[var(--text-main)]">{row.remarks}</span>
                  </div>
                </div>
              ))}
              {moduleSummaries.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <div className="w-16 h-16 bg-[var(--bg-app)] rounded-full flex items-center justify-center mx-auto mb-4 border border-[var(--border-subtle)]">
                    <GraduationCap className="w-8 h-8 text-muted opacity-50" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-main)]">No Module Grades Yet</h3>
                  <p className="text-sm text-muted mt-1">Module GPA breakdowns appear once coursework or exam marks are recorded.</p>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--border-subtle)] print:divide-black">
                <thead className="bg-[var(--bg-app)] print:bg-white border-b border-[var(--border-strong)] print:border-black">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted print:text-black uppercase tracking-wider">Module & Assessment</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted print:text-black uppercase tracking-wider">Date</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted print:text-black uppercase tracking-wider">Score</th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-muted print:text-black uppercase tracking-wider">Feedback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] print:divide-black bg-[var(--bg-card)] print:bg-white">
                  {results.map((item, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-app)] transition-colors">
                      <td className="px-6 py-5">
                        <div className="flex items-center">
                          <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mr-4 shadow-sm border border-blue-200 dark:border-blue-500/20 shrink-0 print:hidden">
                            <FileText className="w-5 h-5"/>
                          </div>
                          <div>
                            <div className="text-sm font-bold text-[var(--text-main)] print:text-black mb-1">{item.asn.title}</div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[var(--bg-app)] border border-[var(--border-strong)] text-muted print:border-none print:p-0">
                              {item.mod.code} - {item.mod.name}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5 whitespace-nowrap text-sm text-muted print:text-black font-semibold">
                        {new Date(item.sub.submittedAt).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-5 whitespace-nowrap">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-bold text-[var(--text-main)] print:text-black">
                            {Math.round((Number(item.sub.grade) / Number(item.asn.marks)) * 100) || 0}%
                          </span>
                          <span className="text-xs font-semibold text-muted">
                            ({item.sub.grade}/{item.asn.marks})
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        {item.sub.feedback ? (
                          <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)] print:border-none print:p-0 print:bg-transparent">
                            <p className="text-sm text-[var(--text-main)] print:text-black line-clamp-2 print:line-clamp-none italic font-medium" title={item.sub.feedback}>
                              "{item.sub.feedback}"
                            </p>
                          </div>
                        ) : (
                          <span className="text-sm text-muted print:text-black italic font-semibold">No feedback provided</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {results.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-16 text-center">
                        <div className="w-16 h-16 bg-[var(--bg-app)] rounded-full flex items-center justify-center mx-auto mb-4 border border-[var(--border-subtle)]">
                          <Award className="w-8 h-8 text-muted opacity-50 print:text-black" />
                        </div>
                        <h3 className="text-lg font-bold text-[var(--text-main)] print:text-black">No Grades Yet</h3>
                        <p className="text-sm text-muted print:text-black mt-1 max-w-sm mx-auto">Your graded assignments will appear here once marked by your instructors.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden print:hidden flex flex-col divide-y divide-[var(--border-subtle)]">
              {results.map((item, idx) => (
                <div key={idx} className="p-5 flex flex-col space-y-4 bg-[var(--bg-card)]">
                  <div className="flex justify-between items-start">
                    <div className="flex items-start">
                      <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mr-3 shadow-sm border border-blue-200 dark:border-blue-500/20 shrink-0">
                        <FileText className="w-5 h-5"/>
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--text-main)]">{item.asn.title}</div>
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[var(--bg-app)] border border-[var(--border-strong)] text-muted mt-1">
                          {item.mod.code}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end whitespace-nowrap ml-4">
                      <div className="flex items-baseline">
                        <span className="text-xl font-bold text-[var(--text-main)]">
                          {Math.round((Number(item.sub.grade) / Number(item.asn.marks)) * 100) || 0}%
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-muted">{item.sub.grade}/{item.asn.marks}</span>
                    </div>
                  </div>

                  <div className="flex justify-between items-center py-2 border-y border-[var(--border-subtle)]">
                    <span className="text-xs font-bold text-muted uppercase tracking-wider">Date</span>
                    <span className="text-sm text-[var(--text-main)] font-semibold">
                      {new Date(item.sub.submittedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div>
                    <span className="text-xs font-bold text-muted uppercase tracking-wider block mb-2">Instructor Feedback</span>
                    {item.sub.feedback ? (
                      <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)] shadow-inner">
                        <p className="text-sm text-[var(--text-main)] italic font-medium">
                          "{item.sub.feedback}"
                        </p>
                      </div>
                    ) : (
                      <span className="text-sm text-muted italic font-semibold">No feedback provided</span>
                    )}
                  </div>
                </div>
              ))}
              {results.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <div className="w-16 h-16 bg-[var(--bg-app)] rounded-full flex items-center justify-center mx-auto mb-4 border border-[var(--border-subtle)]">
                    <Award className="w-8 h-8 text-muted opacity-50" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-main)]">No Grades Yet</h3>
                  <p className="text-sm text-muted mt-1">Your graded assignments will appear here once marked by your instructors.</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
