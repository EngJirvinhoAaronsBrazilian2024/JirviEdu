import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  db,
  collection,
  getDocs,
  deleteDoc,
  doc,
  mutationEmitter,
} from '../../lib/db';
import { supabase } from '../../lib/supabase';
import {
  Database,
  Trash2,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckSquare,
  Square,
  Users,
  GraduationCap,
  BookOpen,
  UserCheck,
  Video,
  FileText,
  Inbox,
  FileDown,
  CalendarCheck,
  Award,
  MessageSquare,
  Megaphone,
  Bell,
  Activity,
  Loader2,
} from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '../UIProvider';
import { TableSkeleton } from '../Skeleton';

type CategoryId =
  | 'students'
  | 'teachers'
  | 'modules'
  | 'enrollments'
  | 'lectures'
  | 'assignments'
  | 'submissions'
  | 'learning_materials'
  | 'attendance'
  | 'gradebooks'
  | 'qa'
  | 'announcements'
  | 'notifications'
  | 'activity_logs';

interface ManagedRow {
  rowKey: string;
  id: string;
  primary: string;
  secondary: string;
  meta: string;
  timestamp?: number;
  raw: Record<string, any>;
}

interface CategoryConfig {
  id: CategoryId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  cascadeNote?: string;
}

const CATEGORIES: CategoryConfig[] = [
  {
    id: 'students',
    label: 'Students',
    description: 'Student accounts and login credentials.',
    icon: Users,
    cascadeNote: 'Also deletes associated login passwords, enrollments, and submissions.',
  },
  {
    id: 'teachers',
    label: 'Teachers',
    description: 'Instructor accounts and credentials.',
    icon: GraduationCap,
    cascadeNote: 'Also removes associated teacher login passwords.',
  },
  {
    id: 'modules',
    label: 'Modules',
    description: 'Courses and their academic structure.',
    icon: BookOpen,
    cascadeNote: 'Also deletes module enrollments, lectures, assignments, submissions, materials, gradebooks, and attendance.',
  },
  {
    id: 'enrollments',
    label: 'Enrollments',
    description: 'Student-to-module registration links.',
    icon: UserCheck,
  },
  {
    id: 'lectures',
    label: 'Lectures',
    description: 'Scheduled live sessions and class links.',
    icon: Video,
  },
  {
    id: 'assignments',
    label: 'Assignments',
    description: 'Coursework tasks and deadlines.',
    icon: FileText,
    cascadeNote: 'Also deletes student submissions linked to the assignment.',
  },
  {
    id: 'submissions',
    label: 'Submissions',
    description: 'Student assignment answers and grades.',
    icon: Inbox,
  },
  {
    id: 'learning_materials',
    label: 'Learning Materials',
    description: 'Uploaded lecture notes and resources.',
    icon: FileDown,
  },
  {
    id: 'attendance',
    label: 'Attendance Sessions',
    description: 'Recorded roll calls and check-in codes.',
    icon: CalendarCheck,
  },
  {
    id: 'gradebooks',
    label: 'Gradebooks',
    description: 'Coursework & exam marks records.',
    icon: Award,
  },
  {
    id: 'qa',
    label: 'Student Q&A',
    description: 'Student questions and instructor replies.',
    icon: MessageSquare,
  },
  {
    id: 'announcements',
    label: 'Other Announcements',
    description: 'General module or portal announcements.',
    icon: Megaphone,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'User and broadcast alert messages.',
    icon: Bell,
  },
  {
    id: 'activity_logs',
    label: 'Activity Logs',
    description: 'Portal audit history records.',
    icon: Activity,
  },
];

function safeJson(raw: any): any {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function AdminDataManager() {
  const { toast, confirm } = useUI();
  const [activeCategory, setActiveCategory] = useState<CategoryId>('students');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [dataByCategory, setDataByCategory] = useState<Record<CategoryId, ManagedRow[]>>({
    students: [],
    teachers: [],
    modules: [],
    enrollments: [],
    lectures: [],
    assignments: [],
    submissions: [],
    learning_materials: [],
    attendance: [],
    gradebooks: [],
    qa: [],
    announcements: [],
    notifications: [],
    activity_logs: [],
  });

  const loadAllData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [
        studentsSnap,
        teachersSnap,
        modulesSnap,
        enrollmentsSnap,
        lecturesSnap,
        assignmentsSnap,
        submissionsSnap,
        materialsSnap,
        announcementsSnap,
        notificationsSnap,
        logsSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'students')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'teachers')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'modules')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'enrollments')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'lectures')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'assignments')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'submissions')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'learningMaterials')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'announcements')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'notifications')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'activityLogs')).catch(() => ({ docs: [] })),
      ]);

      const studentMap: Record<string, any> = {};
      const studentRows: ManagedRow[] = studentsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        studentMap[d.id] = data;
        return {
          rowKey: `students:${d.id}`,
          id: d.id,
          primary: data.fullName || 'Unnamed Student',
          secondary: data.regNumber || d.id,
          meta: [data.course, data.email].filter(Boolean).join(' · ') || 'Active Student',
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const teacherRows: ManagedRow[] = teachersSnap.docs.map((d: any) => {
        const data = d.data() as any;
        return {
          rowKey: `teachers:${d.id}`,
          id: d.id,
          primary: data.fullName || 'Unnamed Teacher',
          secondary: data.regNumber || d.id,
          meta: [data.department, data.email].filter(Boolean).join(' · ') || `${(data.assignedModules || []).length} modules`,
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const moduleMap: Record<string, any> = {};
      const moduleRows: ManagedRow[] = modulesSnap.docs.map((d: any) => {
        const data = d.data() as any;
        moduleMap[d.id] = data;
        return {
          rowKey: `modules:${d.id}`,
          id: d.id,
          primary: `${data.code || 'MOD'} — ${data.name || 'Untitled Module'}`,
          secondary: data.instructor || 'No instructor listed',
          meta: data.semester ? `Semester ${data.semester}` : `ID: ${d.id}`,
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const enrollmentRows: ManagedRow[] = enrollmentsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        const st = studentMap[data.studentId];
        const mod = moduleMap[data.moduleId];
        return {
          rowKey: `enrollments:${data.moduleId || '_'}:${data.studentId || d.id}`,
          id: d.id,
          primary: st ? `${st.fullName} (${st.regNumber})` : data.studentId || d.id,
          secondary: mod ? `${mod.code} — ${mod.name}` : data.moduleId || 'Unknown Module',
          meta: data.enrolledAt ? `Enrolled ${new Date(data.enrolledAt).toLocaleDateString()}` : 'Enrollment',
          timestamp: data.enrolledAt || data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const lectureRows: ManagedRow[] = lecturesSnap.docs.map((d: any) => {
        const data = d.data() as any;
        const mod = moduleMap[data.moduleId];
        return {
          rowKey: `lectures:${d.id}`,
          id: d.id,
          primary: data.title || 'Untitled Lecture',
          secondary: mod ? `${mod.code} — ${mod.name}` : data.moduleId || 'Module',
          meta: [data.date, data.time].filter(Boolean).join(' at ') || 'Scheduled lecture',
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const assignmentMap: Record<string, any> = {};
      const assignmentRows: ManagedRow[] = assignmentsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        assignmentMap[d.id] = data;
        const mod = moduleMap[data.moduleId];
        return {
          rowKey: `assignments:${d.id}`,
          id: d.id,
          primary: data.title || 'Untitled Assignment',
          secondary: mod ? `${mod.code} — ${mod.name}` : data.moduleId || 'Module',
          meta: `${data.marks ?? 0} marks${data.deadline ? ` · Due ${new Date(data.deadline).toLocaleDateString()}` : ''}`,
          timestamp: data.createdAt || data.deadline,
          raw: { id: d.id, ...data },
        };
      });

      const submissionRows: ManagedRow[] = submissionsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        const st = studentMap[data.studentId];
        const asn = assignmentMap[data.assignmentId];
        return {
          rowKey: `submissions:${data.assignmentId || '_'}:${data.studentId || d.id}:${d.id}`,
          id: d.id,
          primary: st ? `${st.fullName} (${st.regNumber})` : data.studentId || d.id,
          secondary: asn ? asn.title : `Assignment ${data.assignmentId || 'Unknown'}`,
          meta: data.grade !== undefined ? `Grade: ${data.grade}` : 'Pending grading',
          timestamp: data.submittedAt || data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const materialRows: ManagedRow[] = materialsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        const mod = moduleMap[data.moduleId];
        return {
          rowKey: `materials:${d.id}`,
          id: d.id,
          primary: data.title || data.fileName || 'Untitled Material',
          secondary: mod ? `${mod.code} — ${mod.name}` : data.moduleId || 'Module',
          meta: data.fileType || data.description || 'Study Resource',
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const attendanceRows: ManagedRow[] = [];
      const gradebookRows: ManagedRow[] = [];
      const qaRows: ManagedRow[] = [];
      const otherAnnouncementRows: ManagedRow[] = [];

      announcementsSnap.docs.forEach((d: any) => {
        const data = d.data() as any;
        const mod = moduleMap[data.moduleId];
        const modLabel = mod ? `${mod.code} — ${mod.name}` : data.moduleId || 'Portal';
        const parsed = safeJson(data.content);

        if (data.title === '__ATTENDANCE__' || d.id.startsWith('att_')) {
          const recCount = parsed?.records ? Object.keys(parsed.records).length : 0;
          attendanceRows.push({
            rowKey: `attendance:${d.id}`,
            id: d.id,
            primary: parsed?.topic || 'Attendance Session',
            secondary: modLabel,
            meta: `${parsed?.sessionDate || 'Date N/A'} · ${recCount} records`,
            timestamp: data.createdAt || parsed?.updatedAt,
            raw: { id: d.id, ...data },
          });
        } else if (data.title === '__GRADEBOOK__' || d.id.startsWith('gb_')) {
          const entryCount = parsed?.entries ? Object.keys(parsed.entries).length : 0;
          gradebookRows.push({
            rowKey: `gradebooks:${d.id}`,
            id: d.id,
            primary: `${mod?.code || data.moduleId || 'Module'} Gradebook`,
            secondary: parsed?.examTitle || 'Final Exam',
            meta: `${entryCount} student entries · ${parsed?.published ? 'Published' : 'Draft'}`,
            timestamp: parsed?.updatedAt || data.createdAt,
            raw: { id: d.id, ...data },
          });
        } else if (data.title === '__QA__' || d.id.startsWith('qa_')) {
          qaRows.push({
            rowKey: `qa:${d.id}`,
            id: d.id,
            primary: parsed?.subject || 'Student Question',
            secondary: `${parsed?.studentName || 'Student'} · ${modLabel}`,
            meta: `${parsed?.status || 'open'} · ${Array.isArray(parsed?.replies) ? parsed.replies.length : 0} replies`,
            timestamp: parsed?.updatedAt || data.createdAt,
            raw: { id: d.id, ...data },
          });
        } else {
          otherAnnouncementRows.push({
            rowKey: `announcements:${d.id}`,
            id: d.id,
            primary: data.title || 'Announcement',
            secondary: modLabel,
            meta: (data.content || '').slice(0, 80) || 'Announcement',
            timestamp: data.createdAt,
            raw: { id: d.id, ...data },
          });
        }
      });

      const notificationRows: ManagedRow[] = notificationsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        return {
          rowKey: `notifications:${d.id}`,
          id: d.id,
          primary: data.title || 'Notification',
          secondary: `Target: ${data.userId || 'all'}`,
          meta: (data.message || '').slice(0, 90),
          timestamp: data.createdAt,
          raw: { id: d.id, ...data },
        };
      });

      const logRows: ManagedRow[] = logsSnap.docs.map((d: any) => {
        const data = d.data() as any;
        return {
          rowKey: `logs:${d.id}`,
          id: d.id,
          primary: data.action || 'Activity',
          secondary: `${data.userId || 'unknown'} (${data.userType || 'user'})`,
          meta: data.details || '',
          timestamp: data.createdAt || data.timestamp,
          raw: { id: d.id, ...data },
        };
      });

      const sortDesc = (arr: ManagedRow[]) =>
        arr.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      setDataByCategory({
        students: sortDesc(studentRows),
        teachers: sortDesc(teacherRows),
        modules: sortDesc(moduleRows),
        enrollments: sortDesc(enrollmentRows),
        lectures: sortDesc(lectureRows),
        assignments: sortDesc(assignmentRows),
        submissions: sortDesc(submissionRows),
        learning_materials: sortDesc(materialRows),
        attendance: sortDesc(attendanceRows),
        gradebooks: sortDesc(gradebookRows),
        qa: sortDesc(qaRows),
        announcements: sortDesc(otherAnnouncementRows),
        notifications: sortDesc(notificationRows),
        activity_logs: sortDesc(logRows),
      });
    } catch (err) {
      console.error('Failed loading data manager:', err);
      toast.error('Failed to load records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAllData();
    const unsub = mutationEmitter.subscribe(() => {
      loadAllData();
    });
    return () => {
      unsub();
    };
  }, [loadAllData]);

  useEffect(() => {
    setSelectedKeys(new Set());
    setSearchTerm('');
  }, [activeCategory]);

  const currentRows = dataByCategory[activeCategory] || [];
  const activeConfig = CATEGORIES.find((c) => c.id === activeCategory)!;

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return currentRows;
    return currentRows.filter(
      (r) =>
        r.primary.toLowerCase().includes(q) ||
        r.secondary.toLowerCase().includes(q) ||
        r.meta.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
    );
  }, [currentRows, searchTerm]);

  const totalRecordCount = useMemo(
    () => (Object.values(dataByCategory) as ManagedRow[][]).reduce((acc, list) => acc + list.length, 0),
    [dataByCategory]
  );

  const deleteSingleRecord = async (category: CategoryId, row: ManagedRow) => {
    const raw = row.raw;

    switch (category) {
      case 'students': {
        // Cascade enrollments & submissions for this student
        const enrollments = dataByCategory.enrollments.filter((e) => e.raw.studentId === row.id);
        for (const enr of enrollments) {
          if (enr.raw.moduleId) {
            await deleteDoc(doc(db, `modules/${enr.raw.moduleId}/enrollments`, row.id)).catch(() => {});
          }
        }
        const subs = dataByCategory.submissions.filter((s) => s.raw.studentId === row.id);
        for (const sub of subs) {
          if (sub.raw.assignmentId) {
            await deleteDoc(doc(db, `modules/_/assignments/${sub.raw.assignmentId}/submissions`, row.id)).catch(() => {});
          }
        }
        await deleteDoc(doc(db, 'student_passwords', row.id)).catch(() => {});
        await deleteDoc(doc(db, 'students', row.id));
        break;
      }

      case 'teachers': {
        await deleteDoc(doc(db, 'teacher_passwords', row.id)).catch(() => {});
        await deleteDoc(doc(db, 'teachers', row.id));
        break;
      }

      case 'modules': {
        const modId = row.id;
        // Cascade assignments + submissions
        const modAssignments = dataByCategory.assignments.filter((a) => a.raw.moduleId === modId);
        for (const asn of modAssignments) {
          const asnSubs = dataByCategory.submissions.filter((s) => s.raw.assignmentId === asn.id);
          for (const sub of asnSubs) {
            if (sub.raw.studentId) {
              await deleteDoc(doc(db, `modules/${modId}/assignments/${asn.id}/submissions`, sub.raw.studentId)).catch(() => {});
            }
          }
          await deleteDoc(doc(db, `modules/${modId}/assignments`, asn.id)).catch(() => {});
        }
        // Cascade lectures, materials, enrollments, and module announcements
        for (const lec of dataByCategory.lectures.filter((l) => l.raw.moduleId === modId)) {
          await deleteDoc(doc(db, `modules/${modId}/lectures`, lec.id)).catch(() => {});
        }
        for (const mat of dataByCategory.learning_materials.filter((m) => m.raw.moduleId === modId)) {
          await deleteDoc(doc(db, `modules/${modId}/learningMaterials`, mat.id)).catch(() => {});
        }
        for (const enr of dataByCategory.enrollments.filter((e) => e.raw.moduleId === modId)) {
          if (enr.raw.studentId) {
            await deleteDoc(doc(db, `modules/${modId}/enrollments`, enr.raw.studentId)).catch(() => {});
          }
        }
        for (const ann of [
          ...dataByCategory.attendance,
          ...dataByCategory.gradebooks,
          ...dataByCategory.qa,
          ...dataByCategory.announcements,
        ].filter((a) => a.raw.moduleId === modId)) {
          await deleteDoc(doc(db, 'announcements', ann.id)).catch(() => {});
        }
        await deleteDoc(doc(db, 'modules', modId));
        break;
      }

      case 'enrollments': {
        if (raw.moduleId && raw.studentId) {
          await deleteDoc(doc(db, `modules/${raw.moduleId}/enrollments`, raw.studentId));
        } else {
          const { error } = await supabase.from('enrollments').delete().eq('id', row.id);
          if (error) throw error;
          mutationEmitter.emit();
        }
        break;
      }

      case 'lectures': {
        if (raw.moduleId) {
          await deleteDoc(doc(db, `modules/${raw.moduleId}/lectures`, row.id));
        } else {
          await deleteDoc(doc(db, 'lectures', row.id));
        }
        break;
      }

      case 'assignments': {
        const asnSubs = dataByCategory.submissions.filter((s) => s.raw.assignmentId === row.id);
        for (const sub of asnSubs) {
          if (sub.raw.studentId) {
            await deleteDoc(
              doc(db, `modules/${raw.moduleId || '_'}/assignments/${row.id}/submissions`, sub.raw.studentId)
            ).catch(() => {});
          }
        }
        if (raw.moduleId) {
          await deleteDoc(doc(db, `modules/${raw.moduleId}/assignments`, row.id));
        } else {
          await deleteDoc(doc(db, 'assignments', row.id));
        }
        break;
      }

      case 'submissions': {
        if (raw.assignmentId && raw.studentId) {
          await deleteDoc(
            doc(db, `modules/${raw.moduleId || '_'}/assignments/${raw.assignmentId}/submissions`, raw.studentId)
          );
        } else {
          const { error } = await supabase.from('submissions').delete().eq('id', row.id);
          if (error) throw error;
          mutationEmitter.emit();
        }
        break;
      }

      case 'learning_materials': {
        if (raw.moduleId) {
          await deleteDoc(doc(db, `modules/${raw.moduleId}/learningMaterials`, row.id));
        } else {
          await deleteDoc(doc(db, 'learningMaterials', row.id));
        }
        break;
      }

      case 'attendance':
      case 'gradebooks':
      case 'qa':
      case 'announcements': {
        await deleteDoc(doc(db, 'announcements', row.id));
        break;
      }

      case 'notifications': {
        await deleteDoc(doc(db, 'notifications', row.id));
        break;
      }

      case 'activity_logs': {
        await deleteDoc(doc(db, 'activityLogs', row.id));
        break;
      }
    }
  };

  const handleDeleteRow = async (row: ManagedRow) => {
    const ok = await confirm({
      title: `Delete ${activeConfig.label.replace(/s$/, '')}`,
      message: `Permanently delete "${row.primary}"?${activeConfig.cascadeNote ? ` ${activeConfig.cascadeNote}` : ''}`,
      confirmText: 'Delete Permanently',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingKey(row.rowKey);
    try {
      await deleteSingleRecord(activeCategory, row);
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(row.rowKey);
        return next;
      });
      await loadAllData();
      toast.success('Record deleted permanently.');
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to delete record.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteSelected = async () => {
    const targets = filteredRows.filter((r) => selectedKeys.has(r.rowKey));
    if (targets.length === 0) return;

    const ok = await confirm({
      title: `Delete ${targets.length} Selected Records`,
      message: `Permanently delete ${targets.length} item(s) from ${activeConfig.label}?${
        activeConfig.cascadeNote ? ` ${activeConfig.cascadeNote}` : ''
      }`,
      confirmText: `Delete ${targets.length} Item(s)`,
      variant: 'danger',
    });
    if (!ok) return;

    setBulkDeleting(true);
    try {
      for (const row of targets) {
        await deleteSingleRecord(activeCategory, row);
      }
      setSelectedKeys(new Set());
      await loadAllData();
      toast.success(`Deleted ${targets.length} record(s).`);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Some records failed to delete.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteCategoryAll = async () => {
    if (currentRows.length === 0) return;
    const ok = await confirm({
      title: `Delete All ${activeConfig.label}`,
      message: `Permanently wipe ALL ${currentRows.length} records in ${activeConfig.label}?${
        activeConfig.cascadeNote ? ` ${activeConfig.cascadeNote}` : ''
      } This action cannot be undone.`,
      confirmText: `Delete All (${currentRows.length})`,
      variant: 'danger',
    });
    if (!ok) return;

    setBulkDeleting(true);
    try {
      for (const row of currentRows) {
        await deleteSingleRecord(activeCategory, row);
      }
      setSelectedKeys(new Set());
      await loadAllData();
      toast.success(`Cleared all ${currentRows.length} record(s) from ${activeConfig.label}.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to clear category.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedKeys.has(r.rowKey));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        filteredRows.forEach((r) => next.delete(r.rowKey));
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        filteredRows.forEach((r) => next.add(r.rowKey));
        return next;
      });
    }
  };

  const toggleRowSelection = (rowKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <Database className="w-8 h-8 text-red-600 dark:text-red-400 shrink-0" />
            Data Manager &amp; Delete Center
          </h1>
          <p className="mt-1.5 text-sm text-muted font-medium">
            Inspect, filter, and permanently delete any records across all portal tables ({totalRecordCount} total records).
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAllData(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-main)] hover:bg-[var(--bg-app)] disabled:opacity-50 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={clsx('w-4 h-4 mr-2', refreshing && 'animate-spin')} />
          Refresh Data
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Category Selector */}
        <div className="lg:col-span-4 xl:col-span-3">
          {/* Mobile category dropdown */}
          <div className="lg:hidden mb-2">
            <label htmlFor="data-category-select" className="block text-xs font-bold uppercase tracking-wider text-muted mb-1.5">
              Data Category
            </label>
            <select
              id="data-category-select"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value as CategoryId)}
              className="w-full rounded-xl border border-[var(--border-strong)] px-3.5 py-2.5 bg-[var(--bg-card)] text-sm font-bold text-[var(--text-main)] outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label} ({dataByCategory[cat.id]?.length || 0})
                </option>
              ))}
            </select>
          </div>

          {/* Desktop category list */}
          <div className="hidden lg:block premium-card p-2 space-y-1">
            {CATEGORIES.map((cat) => {
              const count = dataByCategory[cat.id]?.length || 0;
              const isActive = activeCategory === cat.id;
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={clsx(
                    'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer text-left',
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-[var(--text-main)] hover:bg-[var(--bg-app)]'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={clsx('w-4 h-4 shrink-0', isActive ? 'text-white' : 'text-muted')} />
                    <span className="truncate">{cat.label}</span>
                  </span>
                  <span
                    className={clsx(
                      'text-xs font-bold tabular-nums px-2 py-0.5 rounded-md shrink-0',
                      isActive ? 'bg-white/20 text-white' : 'bg-[var(--bg-app)] text-muted'
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Category Records */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          <div className="premium-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[var(--text-main)] flex items-center gap-2">
                  <activeConfig.icon className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{activeConfig.label}</span>
                  <span className="text-sm font-bold text-muted tabular-nums">({currentRows.length})</span>
                </h2>
                <p className="text-xs text-muted mt-1">{activeConfig.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedKeys.size > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    disabled={bulkDeleting}
                    className="inline-flex items-center px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {bulkDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Delete Selected ({selectedKeys.size})
                  </button>
                )}

                {currentRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteCategoryAll}
                    disabled={bulkDeleting}
                    className="inline-flex items-center px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                    Delete All in Category
                  </button>
                )}
              </div>
            </div>

            {activeConfig.cascadeNote && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeConfig.cascadeNote}</span>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={`Search ${activeConfig.label.toLowerCase()} by name, code, ID, or details...`}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] text-sm text-[var(--text-main)] placeholder:text-muted outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="premium-card overflow-hidden">
            {loading ? (
              <TableSkeleton rows={6} />
            ) : filteredRows.length === 0 ? (
              <div className="py-14 px-6 text-center">
                <Database className="w-10 h-10 text-muted opacity-40 mx-auto mb-3" />
                <p className="text-base font-bold text-[var(--text-main)]">
                  No {activeConfig.label.toLowerCase()} found
                </p>
                <p className="text-xs text-muted mt-1">
                  {currentRows.length === 0
                    ? 'This table has no records right now.'
                    : 'Try adjusting your search filter.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[var(--border-subtle)]">
                  <thead className="bg-[var(--bg-app)]">
                    <tr>
                      <th className="pl-4 pr-2 py-3.5 text-left w-10">
                        <button
                          type="button"
                          onClick={toggleSelectAllVisible}
                          className="p-1 text-muted hover:text-[var(--text-main)] cursor-pointer"
                          aria-label="Select all visible records"
                        >
                          {allVisibleSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 text-left text-xs font-bold text-muted uppercase tracking-wider">
                        Record
                      </th>
                      <th className="px-4 py-3.5 text-left text-xs font-bold text-muted uppercase tracking-wider hidden sm:table-cell">
                        Context / Details
                      </th>
                      <th className="px-4 py-3.5 text-left text-xs font-bold text-muted uppercase tracking-wider hidden md:table-cell">
                        Date
                      </th>
                      <th className="px-4 py-3.5 text-right text-xs font-bold text-muted uppercase tracking-wider">
                        Delete
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-card)]">
                    {filteredRows.map((row) => {
                      const isChecked = selectedKeys.has(row.rowKey);
                      const isDeleting = deletingKey === row.rowKey;
                      return (
                        <tr
                          key={row.rowKey}
                          className={clsx(
                            'transition-colors',
                            isChecked ? 'bg-blue-50/50 dark:bg-blue-500/10' : 'hover:bg-[var(--bg-app)]'
                          )}
                        >
                          <td className="pl-4 pr-2 py-4 align-top">
                            <button
                              type="button"
                              onClick={() => toggleRowSelection(row.rowKey)}
                              className="p-1 text-muted hover:text-[var(--text-main)] cursor-pointer"
                              aria-label={`Select ${row.primary}`}
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-4 text-sm">
                            <div className="font-bold text-[var(--text-main)] break-words max-w-xs sm:max-w-sm">
                              {row.primary}
                            </div>
                            <div className="text-xs text-muted mt-0.5 font-mono truncate max-w-[220px]">
                              {row.secondary}
                            </div>
                          </td>
                          <td className="px-4 py-4 text-xs text-muted hidden sm:table-cell max-w-xs break-words">
                            {row.meta || '—'}
                          </td>
                          <td className="px-4 py-4 text-xs text-muted tabular-nums whitespace-nowrap hidden md:table-cell">
                            {row.timestamp ? new Date(row.timestamp).toLocaleDateString() : '—'}
                          </td>
                          <td className="px-4 py-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              disabled={isDeleting || bulkDeleting}
                              title={`Delete ${row.primary}`}
                              aria-label={`Delete ${row.primary}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isDeleting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span className="hidden sm:inline">Delete</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
