import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import { db } from '../lib/db';
import { doc, getDoc, collection, query, getDocs } from '../lib/db';
import { 
  LayoutDashboard, BookOpen, Video, FileText, 
  Calendar, FileDown, LogOut, Menu, X, Bell, Settings, PieChart, ChevronLeft, ChevronRight, TrendingUp, Search
} from 'lucide-react';
import clsx from 'clsx';
import { Student, Module } from '../types';
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, isSameMonth, isSameDay, addDays, isToday } from 'date-fns';
import { ResponsiveContainer, PieChart as RePieChart, Pie, Cell, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid } from 'recharts';
import ThemeToggle from './ThemeToggle';
import PWAInstallButton from './PWAInstallButton';
import NotificationBell from './NotificationBell';
import { motion, AnimatePresence } from 'motion/react';

import StudentModules from './student/StudentModules';
import StudentLectures from './student/StudentLectures';
import StudentAssignments from './student/StudentAssignments';
import StudentMaterials from './student/StudentMaterials';
import StudentResults from './student/StudentResults';
import StudentSettings from './student/StudentSettings';
import StudentAttendance from './student/StudentAttendance';
import StudentIdCard from './student/StudentIdCard';
import StudentQA from './student/StudentQA';
import Timetable from './Timetable';
import HeaderSearch from './HeaderSearch';
import { PortalSkeleton } from './Skeleton';
import { getOfflineCache, setOfflineCache, clearOfflineCaches } from '../lib/offlineCache';
import { fetchAllAttendanceSessions } from '../lib/academicRecords';
import { Award, CalendarCheck, CreditCard, MessageSquare } from 'lucide-react';

export default function StudentPortal({ setRole }: { setRole: (role: string | null) => void }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [student, setStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const fetchStudent = async () => {
      const studentId = sessionStorage.getItem('jirvi_student_id') || localStorage.getItem('jirvi_student_id');

      if (!studentId) {
        handleLogout();
        return;
      }

      const cached = getOfflineCache<Student>(`student_profile_${studentId}`);
      if (cached?.data) {
        setStudent(cached.data);
        setLoading(false);
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine && cached?.data) {
        return;
      }

      try {
        const docRef = doc(db, 'students', studentId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const fresh = { id: docSnap.id, ...(docSnap.data() as any) } as Student;
          setStudent(fresh);
          setOfflineCache(`student_profile_${studentId}`, fresh);
        } else if (!cached?.data && (typeof navigator === 'undefined' || navigator.onLine)) {
          handleLogout();
          return;
        }
      } catch (e) {
        console.error(e);
        if (!cached?.data) {
          handleLogout();
          return;
        }
      } finally {
        setLoading(false);
      }
    };
    
    fetchStudent();
  }, []);

  const handleLogout = () => {
    sessionStorage.clear();
    localStorage.removeItem('jirvi_remember_me');
    localStorage.removeItem('jirvi_role');
    localStorage.removeItem('jirvi_student_reg');
    localStorage.removeItem('jirvi_student_id');
    clearOfflineCaches();
    navigator.credentials?.preventSilentAccess?.().catch(() => {});
    setRole(null);
    navigate('/');
  };

  const navigation = [
    { name: 'Dashboard', href: '/student', icon: LayoutDashboard },
    { name: 'Modules', href: '/student/modules', icon: BookOpen },
    { name: 'Lectures', href: '/student/lectures', icon: Video },
    { name: 'Attendance', href: '/student/attendance', icon: CalendarCheck },
    { name: 'Assignments', href: '/student/assignments', icon: FileText },
    { name: 'Results', href: '/student/results', icon: Award },
    { name: 'Timetable', href: '/student/timetable', icon: Calendar },
    { name: 'Materials', href: '/student/materials', icon: FileDown },
    { name: 'Ask Instructor', href: '/student/qa', icon: MessageSquare },
    { name: 'Student ID Card', href: '/student/id-card', icon: CreditCard },
    { name: 'Settings', href: '/student/settings', icon: Settings },
  ];

  if (loading) {
    return <PortalSkeleton />;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-app)] flex print:block">
      {/* Mobile sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden print:hidden">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm" 
              onClick={() => setSidebarOpen(false)} 
            />
            <motion.div 
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
              className="fixed inset-y-0 left-0 w-72 bg-[var(--bg-card)] text-[var(--text-main)] flex flex-col shadow-2xl border-r border-[var(--border-subtle)]"
            >
              <div className="flex items-center justify-between h-20 px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/60 shrink-0">
                <span className="text-xl font-bold text-[var(--text-main)] flex items-center gap-3 tracking-tight">
                  <img src="/pwa-192x192.png" alt="JIRVI EDU" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)] shadow-sm bg-white" />
                  JIRVI EDU
                </span>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="text-muted hover:text-[var(--text-main)] transition-colors p-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  aria-label="Close navigation menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
                {navigation.map((item) => {
                  const current = location.pathname === item.href;
                  return (
                    <Link
                      key={item.name}
                      to={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={clsx(
                        current
                          ? 'bg-blue-600 text-white font-semibold shadow-sm shadow-blue-600/20'
                          : 'text-muted hover:bg-[var(--bg-app)] hover:text-[var(--text-main)] font-medium',
                        'group flex items-center px-4 py-3 text-sm rounded-xl transition-all duration-200'
                      )}
                    >
                      <item.icon className={clsx('mr-4 flex-shrink-0 h-5 w-5', current ? 'text-white' : 'text-muted group-hover:text-[var(--text-main)]')} />
                      {item.name}
                    </Link>
                  );
                })}
              </nav>
              <div className="p-4 sm:p-5 border-t border-[var(--border-subtle)] bg-[var(--bg-app)]/60 shrink-0 space-y-3 pb-safe">
                <PWAInstallButton className="w-full" />
                <button onClick={handleLogout} className="flex items-center justify-center w-full px-4 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors shadow-sm min-h-[44px]">
                  <LogOut className="mr-3 h-4 w-4" />
                  Sign Out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <div className="hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 bg-[var(--bg-card)] text-[var(--text-main)] overflow-hidden lg:border-r border-[var(--border-subtle)] shadow-sm print:hidden z-20">
        <div className="flex items-center h-20 px-8 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/60 shrink-0">
          <span className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-3 tracking-tight">
            <img src="/pwa-192x192.png" alt="JIRVI EDU" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)] shadow-sm bg-white" />
            JIRVI EDU
          </span>
        </div>
        
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
          {navigation.map((item) => {
            const current = location.pathname === item.href;
            return (
              <Link
                key={item.name}
                to={item.href}
                className={clsx(
                  current
                    ? 'bg-blue-600 text-white font-semibold shadow-sm shadow-blue-600/20'
                    : 'text-muted hover:bg-[var(--bg-app)] hover:text-[var(--text-main)] font-medium',
                  'group flex items-center px-4 py-3.5 text-sm rounded-xl transition-all duration-200'
                )}
              >
                <item.icon className={clsx('mr-4 flex-shrink-0 h-5 w-5', current ? 'text-white' : 'text-muted group-hover:text-[var(--text-main)]')} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>
        <div className="p-6 border-t border-[var(--border-subtle)] bg-[var(--bg-app)]/60 shrink-0">
          <div className="flex items-center gap-3 mb-4">
            {student?.photoUrl ? (
              <img src={student.photoUrl} alt="" className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)] shadow-sm" />
            ) : (
              <div className="w-10 h-10 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 rounded-full flex items-center justify-center text-sm font-bold shadow-sm border border-[var(--border-subtle)]">
                {student?.fullName?.charAt(0) || 'S'}
              </div>
            )}
            <div className="overflow-hidden">
              <p className="text-sm font-semibold text-[var(--text-main)] leading-none mb-1 truncate">{student?.fullName || 'Student'}</p>
              <p className="text-xs text-muted leading-none font-medium truncate">{student?.regNumber || 'Not Registered'}</p>
            </div>
          </div>
          <button onClick={handleLogout} className="flex items-center justify-center w-full px-4 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors shadow-sm">
            <LogOut className="mr-3 h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 lg:pl-72 flex flex-col min-h-screen relative z-10 w-full">
        {/* Top Header */}
        <header className="sticky top-0 z-30 pt-safe bg-[var(--bg-card)]/90 backdrop-blur-xl border-b border-[var(--border-subtle)] px-4 sm:px-6 lg:px-8 shadow-sm print:hidden">
          <div className="flex items-center justify-between gap-3 sm:gap-4 h-16 lg:h-20">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-muted hover:text-[var(--text-main)] rounded-xl hover:bg-[var(--bg-app)] transition-colors shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-6 w-6" />
            </button>

            <div className="flex-1 flex items-center justify-end lg:justify-between gap-2.5 sm:gap-4 min-w-0">
              <HeaderSearch
                role="student"
                studentId={student?.id}
                placeholder="Search courses, assignments, materials..."
              />

              <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                <PWAInstallButton className="hidden lg:inline-flex" />
                <ThemeToggle />

                {student?.id && <NotificationBell userId={student.id} />}

                <div className="h-7 w-px bg-[var(--border-subtle)] hidden lg:block"></div>

                <Link
                  to="/student/id-card"
                  title="Open Digital Student ID Card"
                  className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center lg:justify-start gap-3 cursor-pointer p-0.5 lg:p-1 lg:pr-3 rounded-full lg:rounded-xl border border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-app)] transition-all shrink-0"
                >
                  {student?.photoUrl ? (
                    <img src={student.photoUrl} alt="" className="w-9 h-9 rounded-full object-cover border-2 border-white dark:border-[var(--border-subtle)] shadow-sm shrink-0" />
                  ) : (
                    <div className="w-9 h-9 bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 rounded-full flex items-center justify-center text-sm font-bold border-2 border-white dark:border-[var(--border-subtle)] shadow-sm shrink-0">
                      {student?.fullName?.charAt(0) || 'S'}
                    </div>
                  )}
                  <div className="hidden lg:block text-left">
                    <p className="text-sm font-semibold text-[var(--text-main)] leading-none mb-1">{student?.fullName || 'Student'}</p>
                    <p className="text-xs text-muted leading-none font-medium">{student?.regNumber || 'Not Registered'}</p>
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              <Routes>
                <Route path="/" element={<StudentDashboard student={student} />} />
                <Route path="/modules" element={<StudentModules studentId={student?.id || ''} />} />
                <Route path="/lectures" element={<StudentLectures studentId={student?.id || ''} />} />
                <Route path="/attendance" element={<StudentAttendance studentId={student?.id || ''} />} />
                <Route path="/assignments" element={<StudentAssignments studentId={student?.id || ''} />} />
                <Route path="/results" element={<StudentResults student={student} />} />
                <Route path="/timetable" element={<Timetable studentId={student?.id || ''} />} />
                <Route path="/materials" element={<StudentMaterials studentId={student?.id || ''} />} />
                <Route path="/qa" element={<StudentQA student={student} />} />
                <Route path="/id-card" element={<StudentIdCard student={student} />} />
                <Route
                  path="/settings"
                  element={
                    <StudentSettings
                      student={student}
                      studentId={student?.id || ''}
                      onUpdateStudent={(updates) => {
                        setStudent((prev) => {
                          if (!prev) return prev;
                          const next = { ...prev, ...updates };
                          setOfflineCache(`student_profile_${next.id}`, next);
                          return next;
                        });
                      }}
                    />
                  }
                />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

function StudentDashboard({ student }: { student: Student | null }) {
  const [upcomingLectures, setUpcomingLectures] = useState<{mod: Module, lec: any}[]>([]);
  const [allLectures, setAllLectures] = useState<{mod: Module, lec: any}[]>([]);
  const [stats, setStats] = useState({ modules: 0, assignments: 0, upcomingLectures: 0, results: 0 });
  const [attendanceRate, setAttendanceRate] = useState<{ pct: number; total: number }>({ pct: 0, total: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!student?.id) {
      setLoading(false);
      return;
    }

    const fetchLectures = async () => {
      try {
        const q = query(collection(db, 'modules'));
        const snap = await getDocs(q);
        const mods = snap.docs.map(d => ({ id: d.id, ...d.data() } as Module));

        const enrolledMods = (await Promise.all(mods.map(async m => {
          const docSnap = await getDoc(doc(db, `modules/${m.id}/enrollments`, student.id));
          return docSnap.exists() ? m : null;
        }))).filter(Boolean) as Module[];

        const allLecs: {mod: Module, lec: any}[] = [];
        let assignmentsCount = 0;
        let resultsCount = 0;

        await Promise.all(enrolledMods.map(async m => {
          const [lecsSnap, assignmentsSnap] = await Promise.all([
            getDocs(collection(db, `modules/${m.id}/lectures`)),
            getDocs(collection(db, `modules/${m.id}/assignments`))
          ]);
          lecsSnap.docs.forEach(d => {
            allLecs.push({ mod: m, lec: { id: d.id, ...d.data() } });
          });
          assignmentsCount += assignmentsSnap.docs.length;
        }));
        const resultsSnap = await getDocs(collection(db, `students/${student.id}/results`)).catch(() => ({ docs: [] }));
        resultsCount = resultsSnap.docs.length || 0;

        allLecs.sort((a,b) => {
          const dateA = new Date(`${a.lec.date}T${a.lec.time}`).getTime();
          const dateB = new Date(`${b.lec.date}T${b.lec.time}`).getTime();
          return dateA - dateB;
        });
        
        setAllLectures(allLecs);

        const now = new Date();
        now.setHours(0,0,0,0);
        
        const upcoming = allLecs.filter(l => {
          const lDate = new Date(`${l.lec.date}T${l.lec.time}`);
          return lDate.getTime() >= now.getTime();
        });

        setUpcomingLectures(upcoming.slice(0, 3)); 
        setStats({
          modules: enrolledMods.length,
          assignments: assignmentsCount,
          upcomingLectures: upcoming.length,
          results: resultsCount
        });

        try {
          const enrolledIdSet = new Set(enrolledMods.map((m) => m.id));
          const allAttSessions = await fetchAllAttendanceSessions();
          const mySessions = allAttSessions.filter((s) => enrolledIdSet.has(s.moduleId));
          const attendedCount = mySessions.filter((s) => {
            const st = s.records[student.id];
            return st === 'present' || st === 'late';
          }).length;
          const pct = mySessions.length > 0 ? Math.round((attendedCount / mySessions.length) * 100) : 0;
          setAttendanceRate({ pct, total: mySessions.length });
        } catch {
          // Keep default empty state if attendance fetch fails
        }
      } catch (err) {
        console.warn(err);
      } finally {
        setLoading(false);
      }
    };
    fetchLectures();
  }, [student]);

  const [currentDate, setCurrentDate] = useState(new Date());
  
  const handlePrevMonth = () => setCurrentDate(subMonths(currentDate, 1));
  const handleNextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart);
  const endDate = endOfWeek(monthEnd);

  const rows = [];
  let days = [];
  let day = startDate;

  while (day <= endDate) {
    for (let i = 0; i < 7; i++) {
      const formattedDate = format(day, "d");
      const cloneDay = day;
      const isLectureDay = allLectures.some(item => isSameDay(new Date(`${item.lec.date}T${item.lec.time}`), cloneDay));
      const today = isToday(day);
      const isCurrentMonth = isSameMonth(day, monthStart);
      
      days.push(
        <div 
          key={day.toString()} 
          className={clsx(
            "h-10 w-10 flex flex-col items-center justify-center rounded-full text-sm mx-auto transition-all",
            !isCurrentMonth ? "text-muted opacity-40" : today ? "bg-blue-600 text-white font-bold shadow-md shadow-blue-500/30" : "text-[var(--text-main)] hover:bg-[var(--bg-app)] font-medium",
            isLectureDay && !today && isCurrentMonth && "ring-2 ring-blue-500/30 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-bold"
          )}
        >
          <span>{formattedDate}</span>
          {isLectureDay && isCurrentMonth && !today && (
            <div className="w-1 h-1 bg-blue-500 rounded-full mt-0.5 absolute bottom-1.5"></div>
          )}
        </div>
      );
      day = addDays(day, 1);
    }
    rows.push(
      <div className="grid grid-cols-7 gap-1 py-1" key={day.toString()}>
        {days}
      </div>
    );
    days = [];
  }

  const attendanceData = attendanceRate.total > 0
    ? [
        { name: 'Attended', value: attendanceRate.pct, color: '#3b82f6' },
        { name: 'Missed', value: Math.max(0, 100 - attendanceRate.pct), color: '#e2e8f0' }
      ]
    : [
        { name: 'Attended', value: 0, color: '#3b82f6' },
        { name: 'No Sessions', value: 100, color: '#e2e8f0' }
      ];

  const performanceData = [
    { name: 'Week 1', score: 75 },
    { name: 'Week 2', score: 82 },
    { name: 'Week 3', score: 78 },
    { name: 'Week 4', score: 88 },
    { name: 'Week 5', score: 92 },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)]">Welcome back, {student?.fullName?.split(' ')[0] || 'Student'}! 👋</h1>
          <p className="mt-2 text-muted font-medium">Continue your learning journey and stay on top of your schedule.</p>
        </div>
        <Link
          to="/student/modules"
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-semibold shadow-sm shadow-blue-500/20 transition-all active:scale-95 w-fit"
        >
          <BookOpen className="w-5 h-5" />
          Continue Learning
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:grid-cols-2">
        <div className="bg-[var(--bg-card)] p-4 sm:p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400">
            <BookOpen className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col flex-1">
            <p className="text-[10px] sm:text-xs font-semibold text-muted uppercase tracking-wide leading-tight">Enrolled Modules</p>
            <span className="text-xl sm:text-2xl font-bold text-[var(--text-main)] mt-0.5">{stats.modules}</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-4 sm:p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-purple-50 text-purple-600 dark:bg-purple-500/10 dark:text-purple-400">
            <FileText className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col flex-1">
            <p className="text-[10px] sm:text-xs font-semibold text-muted uppercase tracking-wide leading-tight">Total Assignments</p>
            <span className="text-xl sm:text-2xl font-bold text-[var(--text-main)] mt-0.5">{stats.assignments}</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-4 sm:p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-pink-50 text-pink-600 dark:bg-pink-500/10 dark:text-pink-400">
            <Video className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col flex-1">
            <p className="text-[10px] sm:text-xs font-semibold text-muted uppercase tracking-wide leading-tight">Upcoming Lectures</p>
            <span className="text-xl sm:text-2xl font-bold text-[var(--text-main)] mt-0.5">{stats.upcomingLectures}</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-4 sm:p-5 rounded-2xl border border-[var(--border-subtle)] shadow-sm flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
          <div className="p-3 rounded-xl shrink-0 bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400">
            <PieChart className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="flex flex-col flex-1">
            <p className="text-[10px] sm:text-xs font-semibold text-muted uppercase tracking-wide leading-tight">Published Results</p>
            <span className="text-xl sm:text-2xl font-bold text-[var(--text-main)] mt-0.5">{stats.results || 'N/A'}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="premium-card p-6 md:p-8 col-span-1 lg:col-span-2 flex flex-col relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
          
          <div className="flex items-center justify-between mb-8 relative z-10">
            <h2 className="text-xl font-bold text-[var(--text-main)] flex items-center">
              <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center mr-4 border border-blue-200 dark:border-blue-800/50 shadow-inner">
                <Video className="w-5 h-5"/>
              </div>
              Upcoming Live Classes
            </h2>
            <Link to="/student/lectures" className="text-sm font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400">View All</Link>
          </div>
          
          {loading ? (
            <div className="flex-1 flex items-center justify-center min-h-[200px]">
              <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
            </div>
          ) : upcomingLectures.length > 0 ? (
            <div className="space-y-4 flex-1 relative z-10">
              {upcomingLectures.map((item, idx) => {
                const lecDate = new Date(`${item.lec.date}T${item.lec.time}`).getTime();
                const now = Date.now();
                const isPastTime = lecDate <= now;

                return (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-5 bg-[var(--bg-app)] rounded-2xl border border-[var(--border-subtle)] hover:border-blue-300 dark:hover:border-blue-700/50 transition-colors shadow-sm group/item">
                  <div className="flex items-start sm:items-center mb-4 sm:mb-0">
                    <div className="w-12 h-12 bg-white dark:bg-neutral-800 rounded-xl flex items-center justify-center mr-4 shadow-sm border border-[var(--border-subtle)] shrink-0">
                      <Video className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div>
                      <h3 className="font-bold text-[var(--text-main)] text-base group-hover/item:text-blue-600 dark:group-hover/item:text-blue-400 transition-colors">{item.lec.title}</h3>
                      <p className="text-sm font-medium text-muted mt-1">{item.mod.code} • <span className="text-blue-600 dark:text-blue-400 font-semibold">{item.lec.date} at {item.lec.time}</span></p>
                    </div>
                  </div>
                  {isPastTime ? (
                    <a href={item.lec.meetLink} target="_blank" rel="noreferrer" className="px-5 py-2.5 bg-blue-600 text-white border border-transparent rounded-xl hover:bg-blue-700 text-sm font-bold transition-all shadow-sm text-center active:scale-95">Join Class</a>
                  ) : (
                    <button disabled className="px-5 py-2.5 bg-[var(--bg-card)] text-muted border border-[var(--border-strong)] rounded-xl text-sm font-bold cursor-not-allowed opacity-80 text-center">Starts Later</button>
                  )}
                </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-[var(--bg-app)] rounded-2xl border border-[var(--border-subtle)] border-dashed p-8 text-center text-muted flex-1 flex items-center justify-center flex-col min-h-[200px]">
              <div className="w-12 h-12 bg-[var(--bg-card)] rounded-full flex items-center justify-center mb-4 shadow-sm border border-[var(--border-subtle)]">
                <BookOpen className="w-6 h-6 text-muted" />
              </div>
              <p className="font-medium">No upcoming lectures scheduled.</p>
              <p className="text-sm mt-1">Enjoy your free time!</p>
            </div>
          )}
        </div>

        <div className="premium-card p-6 md:p-8 flex flex-col relative overflow-hidden">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-[var(--text-main)] flex items-center">
              <div className="w-10 h-10 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-xl flex items-center justify-center mr-4 border border-emerald-200 dark:border-emerald-800/50 shadow-inner">
                <PieChart className="w-5 h-5"/>
              </div>
              Attendance
            </h2>
            <Link to="/student/attendance" className="text-sm font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
              Check In
            </Link>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center relative">
             <div className="w-full h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <RePieChart>
                    <Pie
                      data={attendanceData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={85}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                      cornerRadius={8}
                    >
                      {attendanceData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 1 ? 'var(--border-strong)' : entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(value: number) => [`${value}%`, '']}
                      contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', borderRadius: '0.75rem', color: 'var(--text-main)', boxShadow: 'var(--shadow-md)' }}
                      itemStyle={{ color: 'var(--text-main)', fontWeight: 'bold' }}
                    />
                  </RePieChart>
                </ResponsiveContainer>
              </div>
              <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none mt-2">
                 <span className="text-4xl font-bold text-[var(--text-main)] tracking-tight">
                   {attendanceRate.total > 0 ? `${attendanceRate.pct}%` : '—'}
                 </span>
                 <span className="text-xs text-muted font-bold uppercase tracking-widest mt-1">
                   {attendanceRate.total > 0 ? 'Overall' : 'No Sessions'}
                 </span>
              </div>
              <div className="mt-8 w-full flex justify-center gap-6">
                 {attendanceData.map((entry, index) => (
                    <div key={index} className="flex items-center text-sm font-medium">
                       <span className="w-3 h-3 rounded-full mr-2.5 shadow-sm" style={{ backgroundColor: index === 1 ? 'var(--border-strong)' : entry.color }}></span>
                       <span className="text-[var(--text-main)]">{entry.name} <span className="text-muted ml-1">{entry.value}%</span></span>
                    </div>
                 ))}
              </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="premium-card p-6 md:p-8 flex flex-col lg:col-span-1">
          <h2 className="text-xl font-bold text-[var(--text-main)] mb-6 flex items-center">
            <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center mr-4 border border-amber-200 dark:border-amber-800/50 shadow-inner">
              <Bell className="w-5 h-5"/>
            </div>
            Announcements
          </h2>
          <div className="bg-[var(--bg-app)] rounded-2xl border border-[var(--border-subtle)] p-6 shadow-sm flex-1 overflow-hidden relative">
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2"></div>
            <div className="relative z-10">
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-bold text-[var(--text-main)]">Welcome to JIRVI EDU</p>
                  <span className="text-[10px] font-bold text-amber-600 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded-full uppercase tracking-wider">New</span>
                </div>
                <p className="text-sm text-muted leading-relaxed">Please make sure to check your enrolled modules for required materials.</p>
              </div>
              
              <div className="h-px bg-[var(--border-subtle)] w-full my-4"></div>
              
              <div>
                <p className="text-sm font-bold text-[var(--text-main)] mb-2">Upcoming Exam Schedule</p>
                <p className="text-sm text-muted leading-relaxed">The final schedule will be posted next week on the dashboard.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="premium-card p-6 md:p-8 lg:col-span-2 flex flex-col">
           <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
              <h2 className="text-xl font-bold text-[var(--text-main)] flex items-center">
                <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center mr-4 border border-indigo-200 dark:border-indigo-800/50 shadow-inner">
                  <Calendar className="w-5 h-5"/>
                </div>
                Academic Calendar
              </h2>
              <div className="flex items-center justify-between bg-[var(--bg-app)] px-2 py-1.5 rounded-xl border border-[var(--border-subtle)] shadow-sm">
                 <button onClick={handlePrevMonth} className="text-muted hover:text-[var(--text-main)] p-1.5 rounded-lg hover:bg-[var(--bg-card)] transition-colors shadow-sm">
                    <ChevronLeft className="w-5 h-5" />
                 </button>
                 <span className="text-sm font-bold text-[var(--text-main)] min-w-[120px] text-center">
                    {format(currentDate, 'MMMM yyyy')}
                 </span>
                 <button onClick={handleNextMonth} className="text-muted hover:text-[var(--text-main)] p-1.5 rounded-lg hover:bg-[var(--bg-card)] transition-colors shadow-sm">
                    <ChevronRight className="w-5 h-5" />
                 </button>
              </div>
           </div>
           
           <div className="flex-1 flex flex-col">
              <div className="grid grid-cols-7 gap-1 mb-3">
                 {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="text-center text-xs font-bold text-muted py-2 uppercase tracking-wider">{day}</div>
                 ))}
              </div>
              <div className="flex-1 flex flex-col relative z-10">
                 {rows}
              </div>
              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center gap-6 text-xs font-semibold text-muted">
                <div className="flex items-center gap-2.5"><span className="w-3 h-3 bg-blue-600 rounded-md shadow-sm"></span> Today</div>
                <div className="flex items-center gap-2.5"><span className="w-3 h-3 bg-blue-100 dark:bg-blue-900/40 border border-blue-300 dark:border-blue-700 rounded-md"></span> Scheduled Lecture</div>
              </div>
           </div>
        </div>
      </div>

      <div className="premium-card p-6 md:p-8">
        <h2 className="text-xl font-bold text-[var(--text-main)] mb-8 flex items-center">
          <div className="w-10 h-10 bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 rounded-xl flex items-center justify-center mr-4 border border-purple-200 dark:border-purple-800/50 shadow-inner">
            <TrendingUp className="w-5 h-5" />
          </div>
          Performance Trend
        </h2>
        <div className="w-full h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={performanceData} margin={{ top: 5, right: 20, left: -20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="4 4" stroke="var(--border-subtle)" vertical={false} />
              <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} dy={10} />
              <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(val) => `${val}%`} dx={-10} />
              <Tooltip
                contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', borderRadius: '0.75rem', color: 'var(--text-main)', boxShadow: 'var(--shadow-md)' }}
                itemStyle={{ color: 'var(--text-main)', fontWeight: 'bold' }}
                formatter={(value: number) => [`${value}%`, 'Score']}
              />
              <Line 
                type="monotone" 
                dataKey="score" 
                stroke="#8b5cf6" 
                strokeWidth={4} 
                dot={{ fill: 'var(--bg-card)', stroke: '#8b5cf6', strokeWidth: 3, r: 6 }} 
                activeDot={{ r: 8, strokeWidth: 0, fill: '#8b5cf6' }} 
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
