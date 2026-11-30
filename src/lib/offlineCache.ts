const CACHE_PREFIX = 'jirvi_cache_';
const OFFLINE_FILES_BUCKET = 'jirvi-offline-materials-v1';
const OFFLINE_FILES_INDEX_KEY = `${CACHE_PREFIX}offline_files`;

export interface CachedPayload<T> {
  updatedAt: number;
  data: T;
}

export interface OfflineFileMeta {
  id: string;
  url: string;
  title: string;
  sizeBytes: number;
  contentType: string;
  cachedAt: number;
}

export function setOfflineCache<T>(key: string, data: T): number {
  const updatedAt = Date.now();
  try {
    const payload: CachedPayload<T> = { updatedAt, data };
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or serialization errors
  }
  return updatedAt;
}

export function getOfflineCache<T>(key: string): CachedPayload<T> | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload<T>;
    if (!parsed || typeof parsed.updatedAt !== 'number' || parsed.data === undefined) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineCaches(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    if (typeof caches !== 'undefined') {
      caches.delete(OFFLINE_FILES_BUCKET).catch(() => {});
    }
  } catch {
    // Ignore storage access errors
  }
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getOfflineDocumentsMap(studentId?: string): Record<string, OfflineFileMeta> {
  try {
    const key = studentId ? `${OFFLINE_FILES_INDEX_KEY}_${studentId}` : OFFLINE_FILES_INDEX_KEY;
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, OfflineFileMeta>;
  } catch {
    return {};
  }
}

function saveOfflineDocumentsMap(map: Record<string, OfflineFileMeta>, studentId?: string): void {
  try {
    const key = studentId ? `${OFFLINE_FILES_INDEX_KEY}_${studentId}` : OFFLINE_FILES_INDEX_KEY;
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export async function cacheDocumentOffline(
  id: string,
  url: string,
  title: string,
  studentId?: string
): Promise<OfflineFileMeta> {
  if (!isSafeHttpUrl(url)) {
    throw new Error('Invalid file URL.');
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Unable to download file (${res.status}).`);
  }
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const blob = await res.blob();

  if (typeof caches !== 'undefined') {
    const cache = await caches.open(OFFLINE_FILES_BUCKET);
    await cache.put(
      url,
      new Response(blob, {
        status: 200,
        headers: { 'Content-Type': contentType },
      })
    );
  }

  const meta: OfflineFileMeta = {
    id,
    url,
    title,
    sizeBytes: blob.size,
    contentType,
    cachedAt: Date.now(),
  };
  const current = getOfflineDocumentsMap(studentId);
  current[id] = meta;
  saveOfflineDocumentsMap(current, studentId);
  return meta;
}

export async function getCachedDocumentBlobUrl(
  url: string
): Promise<{ blobUrl: string; contentType: string } | null> {
  if (!isSafeHttpUrl(url) || typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(OFFLINE_FILES_BUCKET);
    const matched = await cache.match(url);
    if (!matched) return null;
    const contentType = matched.headers.get('content-type') || 'application/octet-stream';
    const blob = await matched.blob();
    return {
      blobUrl: URL.createObjectURL(blob),
      contentType,
    };
  } catch {
    return null;
  }
}

export async function removeOfflineDocument(
  id: string,
  url: string,
  studentId?: string
): Promise<void> {
  try {
    if (typeof caches !== 'undefined' && isSafeHttpUrl(url)) {
      const cache = await caches.open(OFFLINE_FILES_BUCKET);
      await cache.delete(url);
    }
    const current = getOfflineDocumentsMap(studentId);
    delete current[id];
    saveOfflineDocumentsMap(current, studentId);
  } catch {
    // Ignore errors
  }
}
