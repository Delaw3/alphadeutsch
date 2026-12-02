"use client";

import { adminApiBlob } from "./admin-api";

/**
 * Client-side cache for student passport photos.
 *
 * The photo route is Bearer-protected, so `<img src>` cannot fetch it directly:
 * bytes are downloaded with the admin token and turned into an object URL, which
 * is cached here so re-renders, paging and re-visits do not refetch.
 *
 * Bounded on purpose: the oldest object URLs are revoked once the cap is reached,
 * so browsing a long directory cannot grow memory without limit.
 */

const MAX_CACHED_PHOTOS = 240;
/**
 * Legacy photos are ~0.5 MB each, so the directory downloads them in small
 * batches instead of firing one request per visible row at once.
 */
const MAX_CONCURRENT_DOWNLOADS = 4;

const cache = new Map<number, string>();
const inflight = new Map<number, Promise<string>>();

let activeDownloads = 0;
const waiting: Array<() => void> = [];

async function withDownloadSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeDownloads >= MAX_CONCURRENT_DOWNLOADS) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  activeDownloads += 1;
  try {
    return await task();
  } finally {
    activeDownloads -= 1;
    waiting.shift()?.();
  }
}

/** Already-resolved object URL for a student, if any (no network). */
export function cachedStudentPhoto(studentId: number): string | null {
  return cache.get(studentId) ?? null;
}

/** Downloads (once) and resolves an object URL for a student's photo. */
export function loadStudentPhoto(studentId: number): Promise<string> {
  const cached = cache.get(studentId);
  if (cached) return Promise.resolve(cached);

  const pending = inflight.get(studentId);
  if (pending) return pending;

  const task = withDownloadSlot(() =>
    adminApiBlob(`/api/admin/students/${studentId}/photo`),
  )
    .then((blob) => {
      const objectUrl = URL.createObjectURL(blob);
      if (cache.size >= MAX_CACHED_PHOTOS) {
        const oldestKey = cache.keys().next().value;
        if (typeof oldestKey === "number") {
          const oldestUrl = cache.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          cache.delete(oldestKey);
        }
      }
      cache.set(studentId, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      inflight.delete(studentId);
    });

  inflight.set(studentId, task);
  return task;
}

/** Releases every cached photo (used on sign-out). */
export function clearStudentPhotoCache(): void {
  for (const objectUrl of cache.values()) {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      /* ignore */
    }
  }
  cache.clear();
  inflight.clear();
}
