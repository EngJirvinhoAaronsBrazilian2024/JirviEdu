import { db, collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where } from './db';

export type AttendanceStatus = 'present' | 'late' | 'absent';

export interface AttendanceSessionPayload {
  sessionDate: string;
  topic: string;
  lectureId?: string;
  checkInCode?: string;
  codeExpiresAt?: number;
  records: Record<string, AttendanceStatus>;
  updatedAt: number;
}

export interface AttendanceSession extends AttendanceSessionPayload {
  id: string;
  moduleId: string;
  createdAt: number;
}

export interface GradebookEntry {
  courseworkMark?: number;
  examMark?: number;
  comment?: string;
  updatedAt: number;
}

export interface ModuleGradebookPayload {
  examTitle: string;
  maxCourseworkMarks?: number;
  maxExamMarks: number;
  courseworkWeight: number;
  examWeight: number;
  published?: boolean;
  entries: Record<string, GradebookEntry>;
  updatedAt: number;
}

export interface ModuleGradebook extends ModuleGradebookPayload {
  id: string;
  moduleId: string;
}

const ATTENDANCE_TITLE = '__ATTENDANCE__';
const GRADEBOOK_TITLE = '__GRADEBOOK__';

function safeParseJson<T>(raw: any): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function fetchModuleAttendanceSessions(moduleId: string): Promise<AttendanceSession[]> {
  const q = query(collection(db, 'announcements'), where('moduleId', '==', moduleId));
  const snap = await getDocs(q);
  const sessions: AttendanceSession[] = [];
  snap.docs.forEach((d) => {
    const data = d.data() as any;
    if (data?.title === ATTENDANCE_TITLE || d.id.startsWith('att_')) {
      const parsed = safeParseJson<AttendanceSessionPayload>(data.content);
      if (parsed) {
        sessions.push({
          id: d.id,
          moduleId: data.moduleId || moduleId,
          createdAt: data.createdAt || parsed.updatedAt || Date.now(),
          ...parsed,
          records: parsed.records || {},
        });
      }
    }
  });
  return sessions.sort((a, b) => (b.sessionDate || '').localeCompare(a.sessionDate || '') || b.createdAt - a.createdAt);
}

export async function fetchAllAttendanceSessions(): Promise<AttendanceSession[]> {
  const snap = await getDocs(collection(db, 'announcements'));
  const sessions: AttendanceSession[] = [];
  snap.docs.forEach((d) => {
    const data = d.data() as any;
    if (data?.title === ATTENDANCE_TITLE || d.id.startsWith('att_')) {
      const parsed = safeParseJson<AttendanceSessionPayload>(data.content);
      if (parsed && data.moduleId) {
        sessions.push({
          id: d.id,
          moduleId: data.moduleId,
          createdAt: data.createdAt || parsed.updatedAt || Date.now(),
          ...parsed,
          records: parsed.records || {},
        });
      }
    }
  });
  return sessions.sort((a, b) => (b.sessionDate || '').localeCompare(a.sessionDate || '') || b.createdAt - a.createdAt);
}

export async function saveAttendanceSession(
  sessionId: string,
  moduleId: string,
  payload: AttendanceSessionPayload,
  createdAt?: number
): Promise<void> {
  await setDoc(doc(db, 'announcements', sessionId), {
    moduleId,
    title: ATTENDANCE_TITLE,
    content: JSON.stringify(payload),
    createdAt: createdAt || Date.now(),
  });
}

export async function deleteAttendanceSession(sessionId: string): Promise<void> {
  await deleteDoc(doc(db, 'announcements', sessionId));
}

export async function fetchModuleGradebook(moduleId: string): Promise<ModuleGradebook> {
  const gbId = `gb_${moduleId}`;
  const snap = await getDoc(doc(db, 'announcements', gbId));
  if (snap.exists()) {
    const data = snap.data() as any;
    const parsed = safeParseJson<ModuleGradebookPayload>(data?.content);
    if (parsed) {
      return {
        id: gbId,
        moduleId,
        examTitle: parsed.examTitle || 'Final Exam',
        maxCourseworkMarks: Number(parsed.maxCourseworkMarks) > 0 ? Number(parsed.maxCourseworkMarks) : 100,
        maxExamMarks: Number(parsed.maxExamMarks) > 0 ? Number(parsed.maxExamMarks) : 100,
        courseworkWeight: parsed.courseworkWeight ?? 40,
        examWeight: parsed.examWeight ?? 60,
        published: Boolean(parsed.published),
        entries: parsed.entries || {},
        updatedAt: parsed.updatedAt || Date.now(),
      };
    }
  }
  return {
    id: gbId,
    moduleId,
    examTitle: 'Final Exam',
    maxCourseworkMarks: 100,
    maxExamMarks: 100,
    courseworkWeight: 40,
    examWeight: 60,
    published: false,
    entries: {},
    updatedAt: Date.now(),
  };
}

export async function saveModuleGradebook(moduleId: string, payload: ModuleGradebookPayload): Promise<void> {
  const gbId = `gb_${moduleId}`;
  await setDoc(doc(db, 'announcements', gbId), {
    moduleId,
    title: GRADEBOOK_TITLE,
    content: JSON.stringify(payload),
    createdAt: payload.updatedAt || Date.now(),
  });
}

export async function deleteModuleGradebook(moduleId: string): Promise<void> {
  await deleteDoc(doc(db, 'announcements', `gb_${moduleId}`));
}

export function getLetterGrade(percent: number): { letter: string; remarks: string; gradePoint: number } {
  if (percent >= 80) return { letter: 'A', remarks: 'Distinction', gradePoint: 4.0 };
  if (percent >= 70) return { letter: 'B', remarks: 'Credit', gradePoint: 3.0 };
  if (percent >= 60) return { letter: 'C', remarks: 'Good', gradePoint: 2.0 };
  if (percent >= 50) return { letter: 'D', remarks: 'Pass', gradePoint: 1.0 };
  return { letter: 'F', remarks: 'Fail', gradePoint: 0.0 };
}

export function generateCheckInCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function downloadSafeCSV(filename: string, headers: string[], rows: unknown[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// Student–Teacher Q&A / Ask Instructor
// Stored in `announcements` table (`id` prefixed with `qa_`, `title = '__QA__'`)
// ============================================================================

export type QaThreadStatus = 'open' | 'answered' | 'resolved';

export interface QaReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'student' | 'teacher' | 'admin';
  message: string;
  createdAt: number;
}

export interface QaThreadPayload {
  studentId: string;
  studentName: string;
  studentRegNumber: string;
  teacherId?: string;
  teacherName?: string;
  subject: string;
  question: string;
  status: QaThreadStatus;
  replies: QaReply[];
  updatedAt: number;
}

export interface QaThread extends QaThreadPayload {
  id: string;
  moduleId: string;
  createdAt: number;
}

const QA_TITLE = '__QA__';

export async function fetchAllQaThreads(): Promise<QaThread[]> {
  const snap = await getDocs(collection(db, 'announcements'));
  const threads: QaThread[] = [];
  snap.docs.forEach((d) => {
    const data = d.data() as any;
    if (data?.title === QA_TITLE || d.id.startsWith('qa_')) {
      const parsed = safeParseJson<QaThreadPayload>(data.content);
      if (parsed && data.moduleId) {
        threads.push({
          id: d.id,
          moduleId: data.moduleId,
          createdAt: data.createdAt || parsed.updatedAt || Date.now(),
          ...parsed,
          replies: Array.isArray(parsed.replies) ? parsed.replies : [],
          status: parsed.status || 'open',
        });
      }
    }
  });
  return threads.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
}

export async function fetchStudentQaThreads(studentId: string): Promise<QaThread[]> {
  const all = await fetchAllQaThreads();
  return all.filter((t) => t.studentId === studentId);
}

export async function fetchModuleQaThreads(moduleIds?: string[]): Promise<QaThread[]> {
  const all = await fetchAllQaThreads();
  if (!moduleIds) return all;
  const allowed = new Set(moduleIds);
  return all.filter((t) => allowed.has(t.moduleId));
}

export async function createQaThread(
  moduleId: string,
  moduleCode: string,
  payload: Omit<QaThreadPayload, 'replies' | 'status' | 'updatedAt'>,
  notifyTeacherIds: string[]
): Promise<QaThread> {
  const now = Date.now();
  const threadId = `qa_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const fullPayload: QaThreadPayload = {
    ...payload,
    status: 'open',
    replies: [],
    updatedAt: now,
  };

  await setDoc(doc(db, 'announcements', threadId), {
    moduleId,
    title: QA_TITLE,
    content: JSON.stringify(fullPayload),
    createdAt: now,
  });

  const recipients = notifyTeacherIds.length > 0 ? notifyTeacherIds : ['admin'];
  await Promise.all(
    recipients.map((uid) => {
      const notifId = `qna_${now.toString(36)}_${uid}_${Math.random().toString(36).slice(2, 5)}`;
      return setDoc(doc(db, 'notifications', notifId), {
        userId: uid,
        title: `New Student Question (${moduleCode})`,
        message: `${payload.studentName} asked about "${payload.subject}"`,
        read: false,
        createdAt: now,
      });
    })
  );

  return {
    id: threadId,
    moduleId,
    createdAt: now,
    ...fullPayload,
  };
}

export async function replyToQaThread(
  thread: QaThread,
  moduleCode: string,
  reply: Omit<QaReply, 'id' | 'createdAt'>,
  nextStatus?: QaThreadStatus,
  notifyUserIds: string[] = []
): Promise<QaThread> {
  const now = Date.now();
  const newReply: QaReply = {
    id: `rep_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    createdAt: now,
    ...reply,
  };

  const resolvedStatus: QaThreadStatus =
    nextStatus || (reply.authorRole === 'student' ? 'open' : 'answered');

  const updatedPayload: QaThreadPayload = {
    studentId: thread.studentId,
    studentName: thread.studentName,
    studentRegNumber: thread.studentRegNumber,
    teacherId: thread.teacherId,
    teacherName: thread.teacherName,
    subject: thread.subject,
    question: thread.question,
    status: resolvedStatus,
    replies: [...thread.replies, newReply],
    updatedAt: now,
  };

  await setDoc(doc(db, 'announcements', thread.id), {
    moduleId: thread.moduleId,
    title: QA_TITLE,
    content: JSON.stringify(updatedPayload),
    createdAt: thread.createdAt,
  });

  if (notifyUserIds.length > 0) {
    const title =
      reply.authorRole === 'student'
        ? `Student Follow-up (${moduleCode})`
        : `Instructor Reply (${moduleCode})`;
    const message =
      reply.authorRole === 'student'
        ? `${reply.authorName} replied on "${thread.subject}"`
        : `${reply.authorName} replied to your question: "${thread.subject}"`;

    await Promise.all(
      notifyUserIds.map((uid) => {
        const notifId = `qnar_${now.toString(36)}_${uid}_${Math.random().toString(36).slice(2, 5)}`;
        return setDoc(doc(db, 'notifications', notifId), {
          userId: uid,
          title,
          message,
          read: false,
          createdAt: now,
        });
      })
    );
  }

  return {
    ...thread,
    ...updatedPayload,
  };
}

export async function updateQaThreadStatus(
  thread: QaThread,
  status: QaThreadStatus
): Promise<QaThread> {
  const now = Date.now();
  const updatedPayload: QaThreadPayload = {
    studentId: thread.studentId,
    studentName: thread.studentName,
    studentRegNumber: thread.studentRegNumber,
    teacherId: thread.teacherId,
    teacherName: thread.teacherName,
    subject: thread.subject,
    question: thread.question,
    status,
    replies: thread.replies,
    updatedAt: now,
  };

  await setDoc(doc(db, 'announcements', thread.id), {
    moduleId: thread.moduleId,
    title: QA_TITLE,
    content: JSON.stringify(updatedPayload),
    createdAt: thread.createdAt,
  });

  return {
    ...thread,
    ...updatedPayload,
  };
}

export async function deleteQaThread(threadId: string): Promise<void> {
  await deleteDoc(doc(db, 'announcements', threadId));
}

