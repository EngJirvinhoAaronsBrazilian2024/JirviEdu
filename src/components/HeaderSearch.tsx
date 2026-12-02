import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, BookOpen, FileText, Users, GraduationCap, ArrowRight, Compass, FileDown, X } from 'lucide-react';
import { db, collection, getDocs, doc, getDoc } from '../lib/db';

interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Page' | 'Module' | 'Assignment' | 'Material' | 'Student' | 'Teacher';
  route: string;
}

interface HeaderSearchProps {
  role: 'student' | 'admin' | 'teacher';
  studentId?: string;
  assignedModules?: string[];
  placeholder?: string;
}

export default function HeaderSearch({
  role,
  studentId,
  assignedModules,
  placeholder = 'Search...'
}: HeaderSearchProps) {
  const [queryText, setQueryText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<SearchResultItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const staticPages: SearchResultItem[] = useMemo(() => {
    if (role === 'student') {
      return [
        { id: 'p-dash', title: 'Dashboard', subtitle: 'Overview, calendar & attendance', category: 'Page', route: '/student' },
        { id: 'p-mod', title: 'Modules', subtitle: 'Browse & enroll in modules', category: 'Page', route: '/student/modules' },
        { id: 'p-lec', title: 'Live Lectures', subtitle: 'Join scheduled online classes', category: 'Page', route: '/student/lectures' },
        { id: 'p-att', title: 'Attendance & Check-In', subtitle: 'Class attendance rate & session code check-in', category: 'Page', route: '/student/attendance' },
        { id: 'p-asn', title: 'Assignments & Exams', subtitle: 'View deadlines & submit work', category: 'Page', route: '/student/assignments' },
        { id: 'p-res', title: 'Academic Results', subtitle: 'Grades, feedback & result slip', category: 'Page', route: '/student/results' },
        { id: 'p-tt', title: 'Timetable', subtitle: 'Monthly & daily class schedule', category: 'Page', route: '/student/timetable' },
        { id: 'p-mat', title: 'Learning Materials', subtitle: 'Course notes & lecture slides', category: 'Page', route: '/student/materials' },
        { id: 'p-qa', title: 'Ask Instructor (Q&A)', subtitle: 'Message module teachers & view replies', category: 'Page', route: '/student/qa' },
        { id: 'p-id', title: 'Digital Student ID Card', subtitle: 'Scannable QR ID card & PDF download', category: 'Page', route: '/student/id-card' },
        { id: 'p-set', title: 'Profile Settings', subtitle: 'Avatar, email & password', category: 'Page', route: '/student/settings' },
      ];
    }
    if (role === 'teacher') {
      return [
        { id: 'p-dash', title: 'Dashboard', subtitle: 'Teaching overview & schedule', category: 'Page', route: '/teacher' },
        { id: 'p-mod', title: 'Modules', subtitle: 'Your assigned modules', category: 'Page', route: '/teacher/modules' },
        { id: 'p-lec', title: 'Lectures', subtitle: 'Schedule & manage live classes', category: 'Page', route: '/teacher/lectures' },
        { id: 'p-att', title: 'Attendance', subtitle: 'Roll call & session check-in codes', category: 'Page', route: '/teacher/attendance' },
        { id: 'p-asn', title: 'Assignments', subtitle: 'Post tasks & grade submissions', category: 'Page', route: '/teacher/assignments' },
        { id: 'p-gb', title: 'Gradebook & Exam Marks', subtitle: 'Module averages, exam scores & CSV export', category: 'Page', route: '/teacher/gradebook' },
        { id: 'p-tt', title: 'Timetable', subtitle: 'Class calendar', category: 'Page', route: '/teacher/timetable' },
        { id: 'p-mat', title: 'Materials', subtitle: 'Upload notes & slides', category: 'Page', route: '/teacher/materials' },
        { id: 'p-qa', title: 'Student Q&A Inbox', subtitle: 'View & reply to student questions', category: 'Page', route: '/teacher/qa' },
        { id: 'p-set', title: 'Profile Settings', subtitle: 'Avatar, email & password', category: 'Page', route: '/teacher/settings' },
      ];
    }
    return [
      { id: 'p-dash', title: 'Dashboard', subtitle: 'System metrics & announcements', category: 'Page', route: '/admin' },
      { id: 'p-stu', title: 'Students', subtitle: 'Manage student accounts', category: 'Page', route: '/admin/students' },
      { id: 'p-tea', title: 'Teachers', subtitle: 'Manage teachers & modules', category: 'Page', route: '/admin/teachers' },
      { id: 'p-mod', title: 'Modules', subtitle: 'Create & edit modules', category: 'Page', route: '/admin/modules' },
      { id: 'p-lec', title: 'Lectures', subtitle: 'Manage live lecture sessions', category: 'Page', route: '/admin/lectures' },
      { id: 'p-att', title: 'Attendance', subtitle: 'Module attendance & check-in codes', category: 'Page', route: '/admin/attendance' },
      { id: 'p-asn', title: 'Assignments', subtitle: 'Assignments & grading', category: 'Page', route: '/admin/assignments' },
      { id: 'p-gb', title: 'Gradebook & Exams', subtitle: 'Exam marks & CSV grade sheets', category: 'Page', route: '/admin/gradebook' },
      { id: 'p-tt', title: 'Timetable', subtitle: 'Institution schedule', category: 'Page', route: '/admin/timetable' },
      { id: 'p-mat', title: 'Materials', subtitle: 'Course materials & files', category: 'Page', route: '/admin/materials' },
      { id: 'p-qa', title: 'Student Q&A Inbox', subtitle: 'Review & reply to student questions', category: 'Page', route: '/admin/qa' },
      { id: 'p-log', title: 'Activity Logs', subtitle: 'Recent system activity', category: 'Page', route: '/admin/activity-logs' },
      { id: 'p-dat', title: 'Data Manager & Delete Center', subtitle: 'Inspect and delete any app records or categories', category: 'Page', route: '/admin/data-manager' },
      { id: 'p-set', title: 'Admin Settings & Reset Queue', subtitle: 'One-click password resets & admin credentials', category: 'Page', route: '/admin/settings' },
    ];
  }, [role]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadSearchIndex = async () => {
    if (loaded || loading) return;
    setLoading(true);
    try {
      const collected: SearchResultItem[] = [];
      const basePath = `/${role}`;

      const modsSnap = await getDocs(collection(db, 'modules'));
      let mods = modsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

      if (role === 'student' && studentId) {
        const enrolledChecks = await Promise.all(
          mods.map(async (m) => {
            const snap = await getDoc(doc(db, `modules/${m.id}/enrollments`, studentId));
            return snap.exists() ? m : null;
          })
        );
        mods = enrolledChecks.filter(Boolean);
      } else if (role === 'teacher' && assignedModules) {
        mods = mods.filter((m) => assignedModules.includes(m.id));
      }

      mods.forEach((m) => {
        collected.push({
          id: `mod-${m.id}`,
          title: `${m.code} - ${m.name}`,
          subtitle: m.description || 'Module',
          category: 'Module',
          route: `${basePath}/modules`,
        });
      });

      await Promise.all(
        mods.map(async (m) => {
          const [asnSnap, matSnap] = await Promise.all([
            getDocs(collection(db, `modules/${m.id}/assignments`)).catch(() => ({ docs: [] as any[] })),
            getDocs(collection(db, `modules/${m.id}/learningMaterials`)).catch(() => ({ docs: [] as any[] })),
          ]);

          asnSnap.docs.forEach((d) => {
            const data = d.data() as any;
            collected.push({
              id: `asn-${d.id}`,
              title: data.title || 'Assignment',
              subtitle: `${m.code} • Assignment`,
              category: 'Assignment',
              route: `${basePath}/assignments`,
            });
          });

          matSnap.docs.forEach((d) => {
            const data = d.data() as any;
            collected.push({
              id: `mat-${d.id}`,
              title: data.title || 'Material',
              subtitle: `${m.code} • Learning Resource`,
              category: 'Material',
              route: `${basePath}/materials`,
            });
          });
        })
      );

      if (role === 'admin') {
        const [studSnap, teaSnap] = await Promise.all([
          getDocs(collection(db, 'students')).catch(() => ({ docs: [] as any[] })),
          getDocs(collection(db, 'teachers')).catch(() => ({ docs: [] as any[] })),
        ]);
        studSnap.docs.forEach((d) => {
          const data = d.data() as any;
          collected.push({
            id: `stu-${d.id}`,
            title: data.fullName || 'Student',
            subtitle: `${data.regNumber || ''} • ${data.course || 'Student'}`,
            category: 'Student',
            route: '/admin/students',
          });
        });
        teaSnap.docs.forEach((d) => {
          const data = d.data() as any;
          collected.push({
            id: `tea-${d.id}`,
            title: data.fullName || 'Teacher',
            subtitle: `${data.regNumber || ''} • Teacher`,
            category: 'Teacher',
            route: '/admin/teachers',
          });
        });
      }

      setItems(collected);
      setLoaded(true);
    } catch {
      // Keep static pages searchable even when offline
    } finally {
      setLoading(false);
    }
  };

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const combined = [...staticPages, ...items];
    if (!q) return staticPages.slice(0, 6);
    return combined
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [queryText, staticPages, items]);

  const handleSelect = (item: SearchResultItem) => {
    setIsOpen(false);
    setQueryText('');
    navigate(item.route);
  };

  const getCategoryIcon = (category: SearchResultItem['category']) => {
    switch (category) {
      case 'Module':
        return <BookOpen className="w-4 h-4 text-blue-500" />;
      case 'Assignment':
        return <FileText className="w-4 h-4 text-emerald-500" />;
      case 'Material':
        return <FileDown className="w-4 h-4 text-purple-500" />;
      case 'Student':
        return <Users className="w-4 h-4 text-orange-500" />;
      case 'Teacher':
        return <GraduationCap className="w-4 h-4 text-indigo-500" />;
      default:
        return <Compass className="w-4 h-4 text-muted" />;
    }
  };

  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mobileOpen) {
      loadSearchIndex();
      setTimeout(() => mobileInputRef.current?.focus(), 60);
    }
  }, [mobileOpen]);

  const handleSelectItem = (item: SearchResultItem) => {
    setIsOpen(false);
    setMobileOpen(false);
    setQueryText('');
    navigate(item.route);
  };

  return (
    <>
      {/* Mobile Search Trigger Button */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="lg:hidden min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] text-muted hover:text-[var(--text-main)] hover:border-[var(--border-strong)] transition-all shadow-sm cursor-pointer shrink-0"
        aria-label="Search"
        title="Search"
      >
        <Search className="w-5 h-5" />
      </button>

      {/* Mobile Expandable Search Overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] border-b border-[var(--border-strong)] shadow-2xl pt-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 p-3">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-muted" />
                </div>
                <input
                  ref={mobileInputRef}
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setMobileOpen(false);
                    } else if (e.key === 'Enter' && results.length > 0) {
                      e.preventDefault();
                      handleSelectItem(results[0]);
                    }
                  }}
                  className="block w-full pl-9 pr-8 py-2.5 border border-[var(--border-strong)] rounded-xl bg-[var(--bg-app)] text-[var(--text-main)] placeholder-muted focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  placeholder={placeholder}
                  aria-label={placeholder}
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={() => setQueryText('')}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-muted hover:text-[var(--text-main)]"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 text-sm font-bold text-muted hover:text-[var(--text-main)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-app)] px-4 py-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>{queryText.trim() ? 'Search Results' : 'Quick Navigation'}</span>
              {loading && <span>Syncing...</span>}
            </div>

            {results.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted">
                No matches found for "{queryText}"
              </div>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-app)] transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                      {getCategoryIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-[var(--text-main)] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-muted truncate">{item.subtitle}</p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted shrink-0">
                      {item.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Desktop Inline Search */}
      <div ref={containerRef} className="hidden lg:flex flex-1 max-w-md relative mr-auto">
        <div className="relative w-full">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-muted" />
          </div>
          <input
            type="text"
            value={queryText}
            onFocus={() => {
              setIsOpen(true);
              loadSearchIndex();
            }}
            onChange={(e) => {
              setQueryText(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsOpen(false);
              } else if (e.key === 'Enter' && results.length > 0) {
                e.preventDefault();
                handleSelect(results[0]);
              }
            }}
            className="block w-full pl-10 pr-9 py-2.5 border border-[var(--border-strong)] rounded-xl leading-5 bg-[var(--bg-app)] text-[var(--text-main)] placeholder-muted focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all sm:text-sm shadow-inner"
            placeholder={placeholder}
            aria-label={placeholder}
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-[var(--text-main)]"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-2xl overflow-hidden z-50">
            <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>{queryText.trim() ? 'Search Results' : 'Quick Navigation'}</span>
              {loading && <span>Syncing...</span>}
            </div>
            {results.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted">
                No matches found for "{queryText}"
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-app)] transition-colors group cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                      {getCategoryIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-[var(--text-main)] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {item.title}
                      </p>
                      <p className="text-xs text-muted truncate">{item.subtitle}</p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--bg-app)] text-muted border border-[var(--border-subtle)]">
                      {item.category}
                    </span>
                    <ArrowRight className="w-4 h-4 text-muted opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
