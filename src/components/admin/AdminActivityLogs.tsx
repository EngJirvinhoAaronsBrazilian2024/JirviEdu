import React, { useState, useEffect } from 'react';
import { db, collection, query, onSnapshot, deleteDoc, doc } from '../../lib/db';
import { Clock, User, Filter, Download, Trash2, Activity } from 'lucide-react';
import { useUI } from '../UIProvider';

export default function AdminActivityLogs() {
  const { toast, confirm } = useUI();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'activityLogs'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: any[] = [];
      snapshot.docs.forEach((d: any) => {
        data.push({ id: d.id, ...d.data() });
      });
      data.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setLogs(data);
      setLoading(false);
    }, (err) => {
      console.error('Error fetching logs:', err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const filteredLogs = logs.filter(log => filter === 'all' || log.userType === filter);

  const handleDeleteLog = async (logId: string) => {
    const ok = await confirm({
      title: 'Delete Activity Log',
      message: 'Remove this activity log entry permanently?',
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'activityLogs', logId));
      setLogs(prev => prev.filter(l => l.id !== logId));
      toast.success('Activity log deleted.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete log entry.');
    }
  };

  const handleClearFilteredLogs = async () => {
    if (filteredLogs.length === 0) return;
    const label = filter === 'all' ? 'all activity logs' : `all ${filter} activity logs`;
    const ok = await confirm({
      title: 'Clear Activity Logs',
      message: `Permanently delete ${filteredLogs.length} entries (${label})? This cannot be undone.`,
      confirmText: 'Delete All',
      variant: 'danger',
    });
    if (!ok) return;

    setDeleting(true);
    try {
      const idsToDelete = new Set(filteredLogs.map(l => l.id));
      await Promise.all(filteredLogs.map(l => deleteDoc(doc(db, 'activityLogs', l.id))));
      setLogs(prev => prev.filter(l => !idsToDelete.has(l.id)));
      toast.success(`Deleted ${filteredLogs.length} activity log(s).`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear activity logs.');
    } finally {
      setDeleting(false);
    }
  };

  const exportToCSV = () => {
    const csvData = [
      ['Action', 'Details', 'User ID', 'Role', 'Timestamp'],
      ...filteredLogs.map(log => [
        `"${(log.action || '').replace(/"/g, '""')}"`,
        `"${(log.details || '').replace(/"/g, '""')}"`,
        `"${(log.userId || '').replace(/"/g, '""')}"`,
        `"${(log.userType || '').replace(/"/g, '""')}"`,
        `"${new Date(log.createdAt || log.timestamp || Date.now()).toISOString()}"`
      ])
    ].map(e => e.join(",")).join("\n");
    
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `activity-logs-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <Activity className="w-7 h-7 text-blue-600 dark:text-blue-400 shrink-0" />
            Activity Logs
          </h1>
          <p className="mt-1.5 text-sm text-muted font-medium">Monitor and manage system activity records across the portal.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-muted shrink-0" />
            <select 
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-xl border border-[var(--border-strong)] px-3 py-2 text-sm font-semibold bg-[var(--bg-card)] text-[var(--text-main)] focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="teacher">Teacher</option>
              <option value="student">Student</option>
            </select>
          </div>

          <button 
            type="button"
            onClick={exportToCSV}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center px-3.5 py-2 border border-[var(--border-strong)] rounded-xl shadow-sm text-sm font-semibold text-[var(--text-main)] bg-[var(--bg-card)] hover:bg-[var(--bg-app)] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 mr-2" /> 
            Export CSV
          </button>

          {filteredLogs.length > 0 && (
            <button
              type="button"
              onClick={handleClearFilteredLogs}
              disabled={deleting}
              className="inline-flex items-center px-3.5 py-2 border border-red-200 dark:border-red-500/30 rounded-xl shadow-sm text-sm font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {deleting ? 'Clearing...' : filter === 'all' ? 'Clear All' : 'Clear Filtered'}
            </button>
          )}
        </div>
      </div>

      <div className="premium-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-muted">Loading activities...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">No activities logged yet.</div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filteredLogs.map((log) => (
              <li key={log.id} className="p-4 sm:p-5 hover:bg-[var(--bg-app)] transition-colors duration-150">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-col min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                      <span className="text-sm font-bold text-blue-600 dark:text-blue-400">{log.action}</span>
                      <span className="text-muted">•</span>
                      <span className="text-sm text-[var(--text-main)] break-words">{log.details}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 mt-1.5">
                      <div className="flex items-center text-xs text-muted">
                        <User className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        <span>{log.userId} ({log.userType})</span>
                      </div>
                      <div className="flex items-center text-xs text-muted tabular-nums">
                        <Clock className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        {new Date(log.createdAt || log.timestamp || Date.now()).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLog(log.id)}
                    title="Delete log entry"
                    aria-label={`Delete log ${log.action}`}
                    className="p-2 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

