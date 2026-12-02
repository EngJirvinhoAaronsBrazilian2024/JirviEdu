import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, BookOpen, Video, FileText, Settings, LogOut, Menu, X, FileDown, Activity, Calendar, CalendarCheck, Award, MessageSquare } from 'lucide-react';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'motion/react';
import ThemeToggle from './ThemeToggle';
import PWAInstallButton from './PWAInstallButton';
import NotificationBell from './NotificationBell';

import AdminModules from './admin/AdminModules';
import AdminLectures from './admin/AdminLectures';
import AdminAssignments from './admin/AdminAssignments';
import AdminMaterials from './admin/AdminMaterials';
import AttendanceManager from './admin/AttendanceManager';
import GradebookManager from './admin/GradebookManager';
import Timetable from './Timetable';
import TeacherDashboard from './teacher/TeacherDashboard';
import TeacherSettings from './teacher/TeacherSettings';
import InstructorQA from './teacher/InstructorQA';
import HeaderSearch from './HeaderSearch';
import { getOfflineCache, setOfflineCache, clearOfflineCaches } from '../lib/offlineCache';
import { db, doc, getDoc } from '../lib/db';
import { Teacher } from '../types';

export default function TeacherPortal({ setRole }: { setRole: (role: string | null) => void }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const teacherId = sessionStorage.getItem('jirvi_student_id') || localStorage.getItem('jirvi_student_id');

  useEffect(() => {
    if (!teacherId) return;
    const cached = getOfflineCache<Teacher>(`teacher_profile_${teacherId}`);
    if (cached?.data) {
      setTeacher(cached.data);
    }

    getDoc(doc(db, 'teachers', teacherId))
      .then((snap) => {
        if (snap.exists()) {
          const fresh = { id: snap.id, ...(snap.data() as any) } as Teacher;
          setTeacher(fresh);
          setOfflineCache(`teacher_profile_${teacherId}`, fresh);
        }
      })
      .catch(() => {});
  }, [teacherId]);

  const handleLogout = () => {
    setRole(null);
    sessionStorage.clear();
    localStorage.removeItem('jirvi_remember_me');
    localStorage.removeItem('jirvi_student_id');
    localStorage.removeItem('jirvi_student_reg');
    localStorage.removeItem('jirvi_role');
    clearOfflineCaches();
    navigator.credentials?.preventSilentAccess?.().catch(() => {});
    navigate('/');
  };

  const navigation = [
    { name: 'Dashboard', href: '/teacher', icon: LayoutDashboard },
    { name: 'Modules', href: '/teacher/modules', icon: BookOpen },
    { name: 'Lectures', href: '/teacher/lectures', icon: Video },
    { name: 'Attendance', href: '/teacher/attendance', icon: CalendarCheck },
    { name: 'Assignments', href: '/teacher/assignments', icon: FileText },
    { name: 'Gradebook', href: '/teacher/gradebook', icon: Award },
    { name: 'Timetable', href: '/teacher/timetable', icon: Calendar },
    { name: 'Materials', href: '/teacher/materials', icon: FileDown },
    { name: 'Student Q&A', href: '/teacher/qa', icon: MessageSquare },
    { name: 'Settings', href: '/teacher/settings', icon: Settings },
  ];

  // We can just reuse Admin components, but they need to be filtered by assignedModules.
  // Wait, Admin components currently fetch ALL modules. 
  // If we just pass `teacherId` or `assignedModules` to them, they can filter. 
  // Let's modify Admin components to accept `assignedModules?: string[]`.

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
              transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
              className="fixed inset-y-0 left-0 w-72 bg-[var(--bg-card)] border-r border-[var(--border-strong)] flex flex-col shadow-2xl"
            >
              <div className="p-6 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-app)]">
                <div className="flex items-center gap-3">
                  <img src="/pwa-192x192.png" alt="JIRVI EDU" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)] shadow-sm bg-white" />
                  <span className="text-xl font-bold tracking-tight text-[var(--text-main)]">Teacher</span>
                </div>
                <button onClick={() => setSidebarOpen(false)} className="text-muted hover:text-[var(--text-main)] p-2 bg-[var(--bg-card)] rounded-xl border border-[var(--border-strong)]">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
                {navigation.map((item) => {
                  const isActive = location.pathname === item.href;
                  return (
                    <Link
                      key={item.name}
                      to={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={clsx(
                        'flex items-center px-4 py-3 text-sm font-bold rounded-xl transition-all',
                        isActive 
                          ? 'bg-indigo-600 text-white shadow-md' 
                          : 'text-muted hover:bg-[var(--bg-app)] hover:text-[var(--text-main)]'
                      )}
                    >
                      <item.icon className={clsx('w-5 h-5 mr-3', isActive ? 'text-white' : 'text-muted')} />
                      {item.name}
                    </Link>
                  );
                })}
              </div>
              <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-app)] shrink-0 space-y-3 pb-safe">
                <div className="flex items-center mb-1 px-1">
                  {teacher?.photoUrl ? (
                    <img src={teacher.photoUrl} alt="" className="w-10 h-10 rounded-full object-cover mr-3 border border-[var(--border-subtle)]" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold mr-3 shadow-inner">
                      {teacher?.fullName?.charAt(0) || 'T'}
                    </div>
                  )}
                  <div className="overflow-hidden">
                    <p className="text-sm font-bold text-[var(--text-main)] truncate">{teacher?.fullName || 'Teacher'}</p>
                    <p className="text-xs text-muted font-medium truncate">{teacher?.email || 'Teacher Portal'}</p>
                  </div>
                </div>
                <PWAInstallButton className="w-full" />
                <button 
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center px-4 py-3 text-sm font-bold text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors min-h-[44px]"
                >
                  <LogOut className="w-5 h-5 mr-2" />
                  Logout
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <div className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-[var(--bg-card)] border-r border-[var(--border-strong)] z-40 print:hidden shadow-lg">
        <div className="p-6 flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]">
          <img src="/pwa-192x192.png" alt="JIRVI EDU" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)] shadow-sm bg-white" />
          <span className="text-xl font-bold tracking-tight text-[var(--text-main)]">Teacher</span>
        </div>
        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-1.5">
          {navigation.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.name}
                to={item.href}
                className={clsx(
                  'flex items-center px-4 py-3 text-sm font-bold rounded-xl transition-all',
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-muted hover:bg-[var(--bg-app)] hover:text-[var(--text-main)]'
                )}
              >
                <item.icon className={clsx('w-5 h-5 mr-3', isActive ? 'text-white' : 'text-muted')} />
                {item.name}
              </Link>
            );
          })}
        </div>
        <div className="p-6 border-t border-[var(--border-subtle)] bg-[var(--bg-app)] shrink-0">
          <div className="flex items-center mb-6">
            {teacher?.photoUrl ? (
              <img src={teacher.photoUrl} alt="" className="w-10 h-10 rounded-full object-cover mr-3 border border-[var(--border-subtle)]" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold mr-3 shadow-inner">
                {teacher?.fullName?.charAt(0) || 'T'}
              </div>
            )}
            <div className="overflow-hidden">
              <p className="text-sm font-bold text-[var(--text-main)] truncate">{teacher?.fullName || 'Teacher'}</p>
              <p className="text-xs text-muted font-medium truncate">{teacher?.email || 'Teacher Portal'}</p>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center justify-center px-4 py-3 text-sm font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-900/10 dark:hover:bg-red-900/20 rounded-xl transition-colors border border-red-100 dark:border-red-900/30"
          >
            <LogOut className="w-5 h-5 mr-2" />
            Sign out
          </button>
        </div>
      </div>

      <div className="lg:pl-72 flex flex-col flex-1 min-h-screen">
        <header className="sticky top-0 z-30 pt-safe px-4 sm:px-6 lg:px-8 bg-[var(--bg-app)]/90 backdrop-blur-xl border-b border-[var(--border-strong)] print:hidden">
          <div className="flex items-center justify-between gap-3 sm:gap-4 h-16 lg:h-20">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-muted hover:text-[var(--text-main)] rounded-xl hover:bg-[var(--bg-card)] transition-colors shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-6 h-6" />
            </button>

            <div className="flex-1 flex items-center justify-end lg:justify-between gap-2.5 sm:gap-4 min-w-0">
              <HeaderSearch
                role="teacher"
                assignedModules={teacher?.assignedModules}
                placeholder="Search modules, assignments, materials..."
              />

              <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                <PWAInstallButton className="hidden lg:inline-flex" />
                <ThemeToggle />
                {teacher?.id && <NotificationBell userId={teacher.id} />}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto w-full">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              <Routes>
                <Route path="/" element={<TeacherDashboard teacher={teacher} />} />
                <Route path="/modules" element={<AdminModules assignedModules={teacher?.assignedModules} />} />
                <Route path="/lectures" element={<AdminLectures assignedModules={teacher?.assignedModules} />} />
                <Route path="/attendance" element={<AttendanceManager assignedModules={teacher?.assignedModules} />} />
                <Route path="/assignments" element={<AdminAssignments assignedModules={teacher?.assignedModules} />} />
                <Route path="/gradebook" element={<GradebookManager assignedModules={teacher?.assignedModules} />} />
                <Route path="/timetable" element={<Timetable assignedModules={teacher?.assignedModules} />} />
                <Route path="/materials" element={<AdminMaterials assignedModules={teacher?.assignedModules} />} />
                <Route
                  path="/qa"
                  element={
                    <InstructorQA
                      assignedModules={teacher?.assignedModules}
                      responderId={teacher?.id || teacherId || 'teacher'}
                      responderName={teacher?.fullName || 'Instructor'}
                      responderRole="teacher"
                    />
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <TeacherSettings
                      teacher={teacher}
                      teacherId={teacherId || ''}
                      onUpdateTeacher={(updates) => {
                        setTeacher((prev) => {
                          if (!prev) return prev;
                          const next = { ...prev, ...updates };
                          setOfflineCache(`teacher_profile_${next.id}`, next);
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
