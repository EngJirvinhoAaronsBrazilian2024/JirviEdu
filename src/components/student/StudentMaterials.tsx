import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../../lib/db';
import { collection, query, getDocs, doc, getDoc, mutationEmitter } from '../../lib/db';
import {
  FileDown,
  BookOpen,
  Download,
  FolderArchive,
  X,
  Eye,
  WifiOff,
  Star,
  CloudDownload,
  CheckCircle2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { Module } from '../../types';
import { logActivity } from '../../lib/activity-logger';
import { motion, AnimatePresence } from 'motion/react';
import clsx from 'clsx';
import { TableSkeleton } from '../Skeleton';
import {
  getOfflineCache,
  setOfflineCache,
  cacheDocumentOffline,
  getCachedDocumentBlobUrl,
  getOfflineDocumentsMap,
  removeOfflineDocument,
  OfflineFileMeta,
} from '../../lib/offlineCache';
import { useUI } from '../UIProvider';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StudentMaterials({ studentId }: { studentId: string }) {
  const { toast } = useUI();
  const [materials, setMaterials] = useState<{ mod: Module; mat: any }[]>([]);
  const [loading, setLoading] = useState(true);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [isUsingCache, setIsUsingCache] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'all' | 'bookmarked' | 'offline'>('all');

  const [bookmarks, setBookmarks] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`jirvi_bookmarks_${studentId}`);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [offlineFiles, setOfflineFiles] = useState<Record<string, OfflineFileMeta>>(() =>
    getOfflineDocumentsMap(studentId)
  );
  const [cachingId, setCachingId] = useState<string | null>(null);

  const [viewingFile, setViewingFile] = useState<{
    name: string;
    url: string;
    isBlob?: boolean;
    contentType?: string;
  } | null>(null);

  useEffect(() => {
    setOfflineFiles(getOfflineDocumentsMap(studentId));
    try {
      const raw = localStorage.getItem(`jirvi_bookmarks_${studentId}`);
      setBookmarks(raw ? new Set(JSON.parse(raw)) : new Set());
    } catch {
      setBookmarks(new Set());
    }
  }, [studentId]);

  useEffect(() => {
    if (!studentId) return;
    const cacheKey = `materials_${studentId}`;
    let isMounted = true;
    let isFetching = false;
    let lastHash = '';

    const cached = getOfflineCache<{ mod: Module; mat: any }[]>(cacheKey);
    if (cached?.data) {
      setMaterials(cached.data);
      lastHash = JSON.stringify(cached.data);
      setCachedAt(cached.updatedAt);
      setLoading(false);
    }

    const fetchMaterials = async () => {
      if (isFetching) return;
      isFetching = true;
      try {
        const q = query(collection(db, 'modules'));
        const snap = await getDocs(q);
        if (!isMounted) return;
        const mods = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Module));

        const enrolledMods: Module[] = [];
        for (const m of mods) {
          const docRef = doc(db, `modules/${m.id}/enrollments`, studentId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            enrolledMods.push(m);
          }
        }

        const allMats: { mod: Module; mat: any }[] = [];
        for (const m of enrolledMods) {
          const matSnap = await getDocs(collection(db, `modules/${m.id}/learningMaterials`));
          matSnap.docs.forEach((d) => {
            allMats.push({ mod: m, mat: { id: d.id, ...d.data() } });
          });
        }

        if (!isMounted) return;

        const sorted = allMats.sort((a, b) => (b.mat.createdAt || 0) - (a.mat.createdAt || 0));
        const newHash = JSON.stringify(sorted);
        if (newHash !== lastHash) {
          setMaterials(sorted);
          lastHash = newHash;
        }
        const savedAt = setOfflineCache(cacheKey, sorted);
        setCachedAt(savedAt);
        setIsUsingCache(false);
      } catch (err) {
        console.error(err);
        if (isMounted && cached?.data) {
          setIsUsingCache(true);
        }
      } finally {
        isFetching = false;
        if (isMounted) setLoading(false);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine && cached?.data) {
      setIsUsingCache(true);
    } else {
      fetchMaterials();
    }
    const unsub = mutationEmitter.subscribe(fetchMaterials);
    return () => {
      isMounted = false;
      unsub();
    };
  }, [studentId]);

  const toggleBookmark = (matId: string) => {
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(matId)) {
        next.delete(matId);
        toast.info('Removed from bookmarks.');
      } else {
        next.add(matId);
        toast.success('Bookmarked material.');
      }
      try {
        localStorage.setItem(`jirvi_bookmarks_${studentId}`, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleToggleOfflineSave = async (item: { mod: Module; mat: any }) => {
    const id = item.mat.id;
    if (offlineFiles[id]) {
      await removeOfflineDocument(id, item.mat.fileUrl, studentId);
      setOfflineFiles(getOfflineDocumentsMap(studentId));
      toast.info(`Removed "${item.mat.title}" from offline storage.`);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('Connect to the internet first to download this file for offline use.');
      return;
    }

    setCachingId(id);
    try {
      await cacheDocumentOffline(id, item.mat.fileUrl, item.mat.title, studentId);
      setOfflineFiles(getOfflineDocumentsMap(studentId));
      toast.success(`"${item.mat.title}" saved for offline reading.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Unable to save file offline (file server may block direct caching).');
    } finally {
      setCachingId(null);
    }
  };

  const closeViewer = () => {
    if (viewingFile?.isBlob && viewingFile.url.startsWith('blob:')) {
      URL.revokeObjectURL(viewingFile.url);
    }
    setViewingFile(null);
  };

  const handleViewMaterial = async (item: { mod: Module; mat: any }) => {
    logActivity('Material Viewed', `Viewed ${item.mat.title} for ${item.mod.code}`, studentId, 'student');
    const cached = await getCachedDocumentBlobUrl(item.mat.fileUrl);
    if (cached) {
      setViewingFile({
        name: item.mat.title,
        url: cached.blobUrl,
        isBlob: true,
        contentType: cached.contentType,
      });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('You are offline and this file has not been saved for offline viewing yet.');
      return;
    }

    try {
      const parsed = new URL(item.mat.fileUrl, window.location.origin);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        toast.error('Invalid material link.');
        return;
      }
      setViewingFile({ name: item.mat.title, url: parsed.toString(), isBlob: false });
    } catch {
      toast.error('Invalid material link.');
    }
  };

  const handleDownloadMaterial = async (item: { mod: Module; mat: any }) => {
    logActivity('Material Downloaded', `Downloaded ${item.mat.title} for ${item.mod.code}`, studentId, 'student');
    const cached = await getCachedDocumentBlobUrl(item.mat.fileUrl);
    if (cached) {
      const a = document.createElement('a');
      a.href = cached.blobUrl;
      a.download = item.mat.title || 'material';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(cached.blobUrl), 3000);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('You are offline and this file is not saved locally.');
      return;
    }

    try {
      const parsed = new URL(item.mat.fileUrl, window.location.origin);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        toast.error('Invalid material link.');
        return;
      }
      const a = document.createElement('a');
      a.href = parsed.toString();
      a.download = item.mat.title || 'material';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      toast.error('Invalid material link.');
    }
  };

  const uniqueModules = Array.from(new Set(materials.map((m) => m.mod.id)))
    .map((id) => materials.find((m) => m.mod.id === id)?.mod)
    .filter(Boolean) as Module[];

  const bookmarkedCount = useMemo(
    () => materials.filter((item) => bookmarks.has(item.mat.id)).length,
    [materials, bookmarks]
  );
  const offlineCount = useMemo(
    () => materials.filter((item) => Boolean(offlineFiles[item.mat.id])).length,
    [materials, offlineFiles]
  );

  const filteredMaterials = materials.filter((item) => {
    const matchesSearch =
      item.mat.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.mod.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.mod.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesModule = selectedModuleFilter === 'all' || item.mod.id === selectedModuleFilter;
    const matchesTab =
      activeTab === 'all' ||
      (activeTab === 'bookmarked' && bookmarks.has(item.mat.id)) ||
      (activeTab === 'offline' && Boolean(offlineFiles[item.mat.id]));
    return matchesSearch && matchesModule && matchesTab;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center">
            <BookOpen className="w-8 h-8 mr-3 text-purple-500" />
            Learning Resources
          </h1>
          <p className="mt-2 text-muted font-medium max-w-2xl">
            Bookmark key resources and save course notes locally to read offline anytime.
          </p>
        </div>
        {isUsingCache && cachedAt && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold">
            <WifiOff className="w-3.5 h-3.5" />
            Offline saved list • {new Date(cachedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      {/* Tabs + Search + Module Filter */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={clsx(
              'px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer',
              activeTab === 'all'
                ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                : 'bg-[var(--bg-card)] text-muted border-[var(--border-strong)] hover:text-[var(--text-main)]'
            )}
          >
            All Resources ({materials.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookmarked')}
            className={clsx(
              'px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5',
              activeTab === 'bookmarked'
                ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                : 'bg-[var(--bg-card)] text-muted border-[var(--border-strong)] hover:text-[var(--text-main)]'
            )}
          >
            <Star className="w-3.5 h-3.5" />
            Bookmarked ({bookmarkedCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('offline')}
            className={clsx(
              'px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5',
              activeTab === 'offline'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-[var(--bg-card)] text-muted border-[var(--border-strong)] hover:text-[var(--text-main)]'
            )}
          >
            <CloudDownload className="w-3.5 h-3.5" />
            Saved Offline ({offlineCount})
          </button>
        </div>

        <div className="premium-card p-4 flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <svg className="h-5 w-5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search by title, module code, or module name..."
              className="block w-full pl-10 pr-3 py-2.5 border border-[var(--border-strong)] rounded-xl leading-5 bg-[var(--bg-app)] text-[var(--text-main)] placeholder-muted focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500 transition-colors shadow-sm font-medium"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="w-full md:w-64 relative shrink-0">
            <select
              value={selectedModuleFilter}
              onChange={(e) => setSelectedModuleFilter(e.target.value)}
              className="block w-full appearance-none pl-3 pr-10 py-2.5 border border-[var(--border-strong)] rounded-xl leading-5 bg-[var(--bg-app)] text-[var(--text-main)] focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500 transition-colors shadow-sm font-bold cursor-pointer"
            >
              <option value="all">All Enrolled Modules</option>
              {uniqueModules.map((mod) => (
                <option key={mod.id} value={mod.id}>
                  {mod.code} - {mod.name}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-muted">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      <div className="premium-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--border-subtle)]">
              <thead className="bg-[var(--bg-app)]">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider">Resource Information</th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider hidden sm:table-cell">Module Context</th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-muted uppercase tracking-wider hidden md:table-cell">Upload Date</th>
                  <th className="px-6 py-4 text-right text-xs font-bold text-muted uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-card)]">
                {filteredMaterials.map((item) => {
                  const isStarred = bookmarks.has(item.mat.id);
                  const cachedMeta = offlineFiles[item.mat.id];
                  const isCaching = cachingId === item.mat.id;

                  return (
                    <tr key={item.mat.id} className="hover:bg-[var(--bg-app)] transition-colors group">
                      <td className="px-6 py-5">
                        <div className="flex items-center">
                          <button
                            type="button"
                            onClick={() => toggleBookmark(item.mat.id)}
                            title={isStarred ? 'Remove bookmark' : 'Bookmark material'}
                            className={clsx(
                              'mr-3 p-2 rounded-xl border transition-colors cursor-pointer shrink-0',
                              isStarred
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-500 border-amber-200 dark:border-amber-500/30'
                                : 'bg-[var(--bg-app)] text-muted border-[var(--border-subtle)] hover:text-amber-500'
                            )}
                          >
                            <Star className={clsx('w-4 h-4', isStarred && 'fill-amber-500')} />
                          </button>
                          <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mr-4 shadow-sm border border-purple-200 dark:border-purple-500/20 shrink-0">
                            <FileDown className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-base font-bold text-[var(--text-main)] mb-0.5 group-hover:text-purple-500 transition-colors flex items-center gap-2 flex-wrap">
                              <span>{item.mat.title}</span>
                              {cachedMeta && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Offline {cachedMeta.sizeBytes ? `• ${formatBytes(cachedMeta.sizeBytes)}` : ''}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-medium text-muted sm:hidden">
                              {item.mod.code} - {item.mod.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5 whitespace-nowrap hidden sm:table-cell">
                        <div className="flex flex-col space-y-1">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[var(--bg-app)] border border-[var(--border-strong)] text-muted w-fit shadow-sm">
                            {item.mod.code}
                          </span>
                          <span className="text-sm font-medium text-[var(--text-main)] truncate max-w-[200px]" title={item.mod.name}>
                            {item.mod.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-5 whitespace-nowrap text-sm text-muted font-medium hidden md:table-cell">
                        {item.mat.createdAt
                          ? new Date(item.mat.createdAt).toLocaleDateString([], {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })
                          : 'N/A'}
                      </td>
                      <td className="px-6 py-5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-2 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() => handleToggleOfflineSave(item)}
                            disabled={isCaching}
                            title={cachedMeta ? 'Remove offline copy' : 'Save file for offline reading'}
                            className={clsx(
                              'inline-flex items-center px-3 py-2 border text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer',
                              cachedMeta
                                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-red-50 hover:text-red-600 hover:border-red-200'
                                : 'bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-main)] hover:border-emerald-500/50 hover:text-emerald-600'
                            )}
                          >
                            {isCaching ? (
                              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                            ) : cachedMeta ? (
                              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                            ) : (
                              <CloudDownload className="w-4 h-4 mr-1.5" />
                            )}
                            {isCaching ? 'Saving...' : cachedMeta ? 'Remove Offline' : 'Save Offline'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleViewMaterial(item)}
                            className="inline-flex items-center px-3.5 py-2 border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-main)] text-xs font-bold rounded-xl shadow-sm hover:bg-[var(--bg-app)] hover:border-purple-500/50 hover:text-purple-500 transition-all cursor-pointer"
                          >
                            <Eye className="w-4 h-4 mr-1.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadMaterial(item)}
                            className="inline-flex items-center px-3.5 py-2 border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-main)] text-xs font-bold rounded-xl shadow-sm hover:bg-[var(--bg-app)] hover:border-purple-500/50 hover:text-purple-500 transition-all cursor-pointer"
                          >
                            Download
                            <Download className="w-4 h-4 ml-1.5 opacity-70" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredMaterials.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-16 text-center">
                      <div className="w-16 h-16 bg-[var(--bg-app)] rounded-full flex items-center justify-center mx-auto mb-4 border border-[var(--border-subtle)]">
                        <FolderArchive className="w-8 h-8 text-muted opacity-50" />
                      </div>
                      <h3 className="text-lg font-bold text-[var(--text-main)]">No resources found</h3>
                      <p className="text-sm text-muted mt-1 max-w-sm mx-auto">
                        {materials.length === 0
                          ? 'No learning materials have been uploaded for your enrolled modules yet.'
                          : 'No materials match your current filter or search criteria.'}
                      </p>
                      {materials.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedModuleFilter('all');
                            setActiveTab('all');
                          }}
                          className="mt-4 px-4 py-2 bg-[var(--bg-app)] border border-[var(--border-strong)] rounded-lg text-sm font-bold text-[var(--text-main)] hover:bg-[var(--border-subtle)] transition-colors"
                        >
                          Clear Filters
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AnimatePresence>
        {viewingFile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50"
            onClick={closeViewer}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[var(--bg-card)] rounded-2xl shadow-2xl max-w-6xl w-full h-[90vh] flex flex-col border border-[var(--border-strong)] overflow-hidden"
            >
              <div className="p-4 border-b border-[var(--border-subtle)] flex justify-between items-center bg-[var(--bg-app)]">
                <div className="flex items-center">
                  <BookOpen className="w-5 h-5 mr-3 text-purple-500" />
                  <div>
                    <h3 className="font-bold text-[var(--text-main)] flex items-center gap-2">
                      Document Viewer
                      {viewingFile.isBlob && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          Offline Copy
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-muted font-medium">{viewingFile.name}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-3">
                  <a
                    href={viewingFile.url}
                    download={viewingFile.isBlob ? viewingFile.name : undefined}
                    target={viewingFile.isBlob ? undefined : '_blank'}
                    rel={viewingFile.isBlob ? undefined : 'noreferrer'}
                    className="text-sm px-4 py-2 bg-purple-600 text-white font-bold hover:bg-purple-700 rounded-xl shadow-sm transition-colors flex items-center"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={closeViewer}
                    className="p-2 text-muted hover:text-[var(--text-main)] hover:bg-[var(--border-subtle)] rounded-xl transition-colors"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <div className="flex-1 w-full bg-[#f8f9fa] dark:bg-neutral-900 flex items-center justify-center overflow-hidden">
                {viewingFile.isBlob && viewingFile.contentType?.startsWith('image/') ? (
                  <img src={viewingFile.url} alt={viewingFile.name} className="max-w-full max-h-full object-contain" />
                ) : (
                  <iframe
                    src={
                      viewingFile.isBlob
                        ? viewingFile.url
                        : `https://docs.google.com/viewer?url=${encodeURIComponent(viewingFile.url)}&embedded=true`
                    }
                    className="w-full h-full border-0"
                    title="Document Preview"
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
