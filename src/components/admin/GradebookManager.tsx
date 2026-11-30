import React, { useState, useEffect, useMemo } from 'react';
import { db, collection, query, onSnapshot, getDocs, doc, setDoc } from '../../lib/db';
import { Module, Student } from '../../types';
import {
  fetchModuleGradebook,
  saveModuleGradebook,
  ModuleGradebook,
  getLetterGrade,
  downloadSafeCSV,
} from '../../lib/academicRecords';
import {
  Award,
  BookOpen,
  Download,
  Loader2,
  Printer,
  Save,
  Search,
  Send,
  Users,
} from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

interface AssignmentMeta {
  id: string;
  title: string;
  marks: number;
}

export default function GradebookManager({ assignedModules }: { assignedModules?: string[] }) {
  const { toast } = useUI();
  const [modules, setModules] = useState<Module[]>([]);
  const [selectedModule, setSelectedModule] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [showAllStudents, setShowAllStudents] = useState(false);
  const [assignments, setAssignments] = useState<AssignmentMeta[]>([]);
  // submissionMap[assignmentId][studentId] = numeric grade | undefined
  const [submissionMap, setSubmissionMap] = useState<Record<string, Record<string, number>>>({});

  const [gradebook, setGradebook] = useState<ModuleGradebook | null>(null);
  const [examTitle, setExamTitle] = useState('Final Exam');
  const [maxExamMarks, setMaxExamMarks] = useState(100);
  const [courseworkWeight, setCourseworkWeight] = useState(40);
  const [examWeight, setExamWeight] = useState(60);
  const [examMarksDraft, setExamMarksDraft] = useState<Record<string, string>>({});
  const [commentsDraft, setCommentsDraft] = useState<Record<string, string>>({});

  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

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
        setStudents(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) } as Student))
            .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''))
        );
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (!selectedModule) {
      setAssignments([]);
      setSubmissionMap({});
      setGradebook(null);
      return;
    }

    const loadModuleGradebook = async () => {
      setLoading(true);
      try {
        const [enrollSnap, asnSnap, gb] = await Promise.all([
          getDocs(collection(db, `modules/${selectedModule}/enrollments`)).catch(() => ({ docs: [] as any[] })),
          getDocs(collection(db, `modules/${selectedModule}/assignments`)).catch(() => ({ docs: [] as any[] })),
          fetchModuleGradebook(selectedModule),
        ]);

        setEnrolledIds(new Set(enrollSnap.docs.map((d) => d.data()?.studentId || d.id)));
        const asns: AssignmentMeta[] = asnSnap.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            title: data.title || 'Assignment',
            marks: Number(data.marks) || 100,
          };
        });
        setAssignments(asns);

        const subMap: Record<string, Record<string, number>> = {};
        await Promise.all(
          asns.map(async (a) => {
            const sSnap = await getDocs(
              collection(db, `modules/${selectedModule}/assignments/${a.id}/submissions`)
            ).catch(() => ({ docs: [] as any[] }));
            subMap[a.id] = {};
            sSnap.docs.forEach((sd) => {
              const sData = sd.data() as any;
              if (sData.grade !== undefined && sData.grade !== null) {
                subMap[a.id][sData.studentId || sd.id] = Number(sData.grade);
              }
            });
          })
        );
        setSubmissionMap(subMap);

        setGradebook(gb);
        setExamTitle(gb.examTitle);
        setMaxExamMarks(gb.maxExamMarks);
        setCourseworkWeight(gb.courseworkWeight);
        setExamWeight(gb.examWeight);

        const marksInit: Record<string, string> = {};
        const commentsInit: Record<string, string> = {};
        Object.entries(gb.entries || {}).forEach(([sid, entry]) => {
          if (entry.examMark !== undefined && entry.examMark !== null) {
            marksInit[sid] = String(entry.examMark);
          }
          if (entry.comment) {
            commentsInit[sid] = entry.comment;
          }
        });
        setExamMarksDraft(marksInit);
        setCommentsDraft(commentsInit);
      } catch (err) {
        console.error(err);
        toast.error('Failed to load module gradebook.');
      } finally {
        setLoading(false);
      }
    };

    loadModuleGradebook();
  }, [selectedModule]);

  const roster = useMemo(() => {
    const base =
      showAllStudents || enrolledIds.size === 0
        ? students
        : students.filter((s) => enrolledIds.has(s.id));
    if (!searchTerm.trim()) return base;
    const q = searchTerm.trim().toLowerCase();
    return base.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) || s.regNumber.toLowerCase().includes(q)
    );
  }, [students, enrolledIds, showAllStudents, searchTerm]);

  const calculateStudentMetrics = (studentId: string) => {
    let earnedCw = 0;
    let totalCw = 0;
    assignments.forEach((a) => {
      const grade = submissionMap[a.id]?.[studentId];
      if (grade !== undefined) {
        earnedCw += grade;
        totalCw += a.marks;
      }
    });
    const cwPct = totalCw > 0 ? (earnedCw / totalCw) * 100 : null;

    const rawExam = examMarksDraft[studentId];
    const hasExam = rawExam !== undefined && rawExam.trim() !== '' && !Number.isNaN(Number(rawExam));
    const examNum = hasExam ? Math.max(0, Math.min(Number(rawExam), maxExamMarks)) : null;
    const examPct = examNum !== null && maxExamMarks > 0 ? (examNum / maxExamMarks) * 100 : null;

    let finalPct = 0;
    if (cwPct !== null && examPct !== null) {
      const totalW = courseworkWeight + examWeight || 100;
      finalPct = (cwPct * courseworkWeight + examPct * examWeight) / totalW;
    } else if (examPct !== null) {
      finalPct = examPct;
    } else if (cwPct !== null) {
      finalPct = cwPct;
    }

    const roundedFinal = Math.round(finalPct * 10) / 10;
    const { letter, remarks } = getLetterGrade(roundedFinal);
    const hasAnyScore = cwPct !== null || examPct !== null;

    return { cwPct, examPct, roundedFinal, letter, remarks, hasAnyScore };
  };

  const handleSaveGradebook = async (publishAndNotify = false) => {
    if (!selectedModule) return;
    setSaving(true);
    try {
      const entries: Record<string, { examMark?: number; comment?: string; updatedAt: number }> = {};
      const allIds = new Set([...Object.keys(examMarksDraft), ...Object.keys(commentsDraft)]);
      allIds.forEach((sid) => {
        const raw = examMarksDraft[sid];
        const parsedMark =
          raw !== undefined && raw.trim() !== '' && !Number.isNaN(Number(raw))
            ? Math.max(0, Math.min(Number(raw), maxExamMarks))
            : undefined;
        const comment = commentsDraft[sid]?.trim() || undefined;
        if (parsedMark !== undefined || comment) {
          entries[sid] = {
            ...(parsedMark !== undefined ? { examMark: parsedMark } : {}),
            ...(comment ? { comment } : {}),
            updatedAt: Date.now(),
          };
        }
      });

      const payload = {
        examTitle: examTitle.trim() || 'Final Exam',
        maxExamMarks: Number(maxExamMarks) > 0 ? Number(maxExamMarks) : 100,
        courseworkWeight: Number(courseworkWeight) || 0,
        examWeight: Number(examWeight) || 0,
        published: publishAndNotify ? true : Boolean(gradebook?.published),
        entries,
        updatedAt: Date.now(),
      };

      await saveModuleGradebook(selectedModule, payload);
      setGradebook({ id: `gb_${selectedModule}`, moduleId: selectedModule, ...payload });

      if (publishAndNotify) {
        const mod = modules.find((m) => m.id === selectedModule);
        const targetIds = Object.keys(entries).filter((sid) => entries[sid].examMark !== undefined);
        await Promise.all(
          targetIds.map((sid) => {
            const notifId = `gb_${Date.now().toString(36)}_${sid}_${Math.random().toString(36).slice(2, 5)}`;
            return setDoc(doc(db, 'notifications', notifId), {
              userId: sid,
              title: `${mod?.code || 'Module'} ${payload.examTitle} Published`,
              message: `Your ${payload.examTitle} mark (${entries[sid].examMark}/${payload.maxExamMarks}) for ${mod?.name || 'your module'} has been published.`,
              read: false,
              createdAt: Date.now(),
            });
          })
        );
        toast.success(`Gradebook saved and ${targetIds.length} student(s) notified.`);
      } else {
        toast.success('Gradebook saved.');
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to save gradebook.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCSV = () => {
    if (!selectedModule) return;
    const mod = modules.find((m) => m.id === selectedModule);
    const headers = [
      'Reg Number',
      'Full Name',
      ...assignments.map((a) => `${a.title} (/${a.marks})`),
      'Coursework %',
      `${examTitle} (/${maxExamMarks})`,
      'Final %',
      'Grade',
      'Remarks',
      'Instructor Comment',
    ];
    const rows = roster.map((stu) => {
      const m = calculateStudentMetrics(stu.id);
      return [
        stu.regNumber,
        stu.fullName,
        ...assignments.map((a) => submissionMap[a.id]?.[stu.id] ?? ''),
        m.cwPct !== null ? `${Math.round(m.cwPct)}%` : '-',
        examMarksDraft[stu.id] ?? '',
        m.hasAnyScore ? `${m.roundedFinal}%` : '-',
        m.hasAnyScore ? m.letter : '-',
        m.hasAnyScore ? m.remarks : '-',
        commentsDraft[stu.id] ?? '',
      ];
    });
    downloadSafeCSV(`${mod?.code || 'module'}_gradebook.csv`, headers, rows);
    toast.success('Gradebook exported to CSV.');
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <Award className="w-8 h-8 text-indigo-500" />
            Gradebook & Exam Marks
          </h1>
          <p className="mt-2 text-muted font-medium">
            Review assignment averages, record final exam marks, and export module grade sheets.
          </p>
        </div>
        {selectedModule && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-main)] hover:bg-[var(--bg-app)] cursor-pointer"
            >
              <Download className="w-4 h-4 mr-2 text-emerald-500" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-main)] hover:bg-[var(--bg-app)] cursor-pointer"
            >
              <Printer className="w-4 h-4 mr-2 text-blue-500" />
              Print
            </button>
          </div>
        )}
      </div>

      {/* Module & Exam Config */}
      <div className="premium-card p-6 md:p-8 space-y-6 print:hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-5">
            <label className="block text-sm font-bold text-[var(--text-main)] mb-2 flex items-center">
              <BookOpen className="w-4 h-4 mr-2 text-indigo-500" />
              Select Module
            </label>
            <select
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] px-4 py-3 bg-[var(--bg-app)] text-[var(--text-main)] font-semibold"
            >
              <option value="">-- Choose a module --</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} - {m.name}
                </option>
              ))}
            </select>
          </div>

          {selectedModule && (
            <>
              <div className="lg:col-span-3">
                <label className="block text-xs font-bold text-muted uppercase tracking-wider mb-1.5">
                  Exam Title
                </label>
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] px-3.5 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-bold text-muted uppercase tracking-wider mb-1.5">
                  Max Exam Marks
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxExamMarks}
                  onChange={(e) => setMaxExamMarks(Number(e.target.value) || 100)}
                  className="w-full rounded-xl border border-[var(--border-strong)] px-3.5 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-bold text-muted uppercase tracking-wider mb-1.5">
                  Weights (CW% / Exam%)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={courseworkWeight}
                    onChange={(e) => {
                      const cw = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setCourseworkWeight(cw);
                      setExamWeight(100 - cw);
                    }}
                    className="w-1/2 rounded-xl border border-[var(--border-strong)] px-2.5 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold text-center"
                  />
                  <span className="text-muted font-bold">/</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={examWeight}
                    onChange={(e) => {
                      const ew = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setExamWeight(ew);
                      setCourseworkWeight(100 - ew);
                    }}
                    className="w-1/2 rounded-xl border border-[var(--border-strong)] px-2.5 py-2.5 bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold text-center"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {selectedModule && (
        <div className="premium-card overflow-hidden">
          <div className="p-5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                placeholder="Filter student by name or reg..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm text-[var(--text-main)]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {enrolledIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllStudents((v) => !v)}
                  className="px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs font-bold text-muted hover:text-[var(--text-main)]"
                >
                  {showAllStudents ? 'Enrolled Only' : 'Show All Students'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSaveGradebook(false)}
                disabled={saving}
                className="inline-flex items-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => handleSaveGradebook(true)}
                disabled={saving}
                className="inline-flex items-center px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                Save & Notify Students
              </button>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : roster.length === 0 ? (
            <div className="p-12 text-center text-muted text-sm">
              <Users className="w-10 h-10 mx-auto opacity-40 mb-2" />
              No students matched in this module.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--border-subtle)]">
                <thead className="bg-[var(--bg-app)]">
                  <tr>
                    <th className="px-4 py-3.5 text-left text-xs font-bold text-muted uppercase tracking-wider">Student</th>
                    {assignments.map((a) => (
                      <th key={a.id} className="px-3 py-3.5 text-center text-xs font-bold text-muted uppercase tracking-wider whitespace-nowrap">
                        {a.title}
                        <span className="block text-[10px] font-medium">/{a.marks}</span>
                      </th>
                    ))}
                    <th className="px-3 py-3.5 text-center text-xs font-bold text-muted uppercase tracking-wider">CW Avg</th>
                    <th className="px-3 py-3.5 text-center text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                      {examTitle} (/{maxExamMarks})
                    </th>
                    <th className="px-3 py-3.5 text-center text-xs font-bold text-muted uppercase tracking-wider">Total</th>
                    <th className="px-3 py-3.5 text-center text-xs font-bold text-muted uppercase tracking-wider">Grade</th>
                    <th className="px-4 py-3.5 text-left text-xs font-bold text-muted uppercase tracking-wider">Remarks / Comment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-card)]">
                  {roster.map((stu) => {
                    const m = calculateStudentMetrics(stu.id);
                    return (
                      <tr key={stu.id} className="hover:bg-[var(--bg-app)] transition-colors">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-bold text-[var(--text-main)]">{stu.fullName}</div>
                          <div className="text-xs text-muted font-medium">{stu.regNumber}</div>
                        </td>
                        {assignments.map((a) => {
                          const score = submissionMap[a.id]?.[stu.id];
                          return (
                            <td key={a.id} className="px-3 py-3.5 text-center text-sm font-semibold text-[var(--text-main)]">
                              {score !== undefined ? score : <span className="text-muted">—</span>}
                            </td>
                          );
                        })}
                        <td className="px-3 py-3.5 text-center text-sm font-bold text-[var(--text-main)]">
                          {m.cwPct !== null ? `${Math.round(m.cwPct)}%` : '—'}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={maxExamMarks}
                            step="0.5"
                            value={examMarksDraft[stu.id] ?? ''}
                            onChange={(e) =>
                              setExamMarksDraft((prev) => ({ ...prev, [stu.id]: e.target.value }))
                            }
                            placeholder="—"
                            className="w-20 px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] text-center text-sm font-bold text-[var(--text-main)] focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-3.5 text-center text-sm font-extrabold text-[var(--text-main)]">
                          {m.hasAnyScore ? `${m.roundedFinal}%` : '—'}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          {m.hasAnyScore ? (
                            <span
                              className={clsx(
                                'inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-extrabold border',
                                m.letter === 'A' || m.letter === 'B'
                                  ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                                  : m.letter === 'C' || m.letter === 'D'
                                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/20'
                                  : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/20'
                              )}
                            >
                              {m.letter}
                            </span>
                          ) : (
                            <span className="text-muted text-sm">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <input
                            type="text"
                            value={commentsDraft[stu.id] ?? ''}
                            onChange={(e) =>
                              setCommentsDraft((prev) => ({ ...prev, [stu.id]: e.target.value }))
                            }
                            placeholder="Optional note..."
                            className="w-full min-w-[150px] px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs text-[var(--text-main)] focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
