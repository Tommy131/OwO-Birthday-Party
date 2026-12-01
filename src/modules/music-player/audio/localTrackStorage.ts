import { validateAudioUrl, type MusicTrack } from "@modules/music-player/domain/playlistLogic";

const URL_STORAGE_KEY = "owo_party_music_urls_v1";
const DB_NAME = "owo-party-music-db";
const DB_VERSION = 1;
const STORE_NAME = "uploads";

interface StoredUploadRecord {
  id: string;
  title: string;
  artist: string;
  blob: Blob;
  addedAt: string;
}

export function loadSavedUrlTracks(): MusicTrack[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(URL_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: MusicTrack[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        "id" in item &&
        "title" in item &&
        "url" in item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.url === "string"
      ) {
        const check = validateAudioUrl(item.url);
        if (check.ok) {
          out.push({
            id: item.id,
            title: item.title,
            artist:
              "artist" in item && typeof item.artist === "string" ? item.artist : "URL Stream",
            url: check.url,
            source: "url",
            addedAt:
              "addedAt" in item && typeof item.addedAt === "string"
                ? item.addedAt
                : new Date().toISOString(),
          });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveUrlTracks(tracks: MusicTrack[]): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    const urlOnly = tracks.filter((t) => t.source === "url");
    window.localStorage.setItem(URL_STORAGE_KEY, JSON.stringify(urlOnly));
  } catch {
    // ignore storage quota errors
  }
}

function openMusicDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveUploadedAudioBlob(
  id: string,
  title: string,
  artist: string,
  blob: Blob,
  addedAt: string
): Promise<void> {
  const db = await openMusicDb();
  if (!db) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const record: StoredUploadRecord = { id, title, artist, blob, addedAt };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadUploadedAudioTracks(): Promise<MusicTrack[]> {
  const db = await openMusicDb();
  if (!db) {
    return [];
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredUploadRecord[] | undefined) ?? [];
        const tracks: MusicTrack[] = rows.map((row) => ({
          id: row.id,
          title: row.title,
          artist: row.artist,
          url: URL.createObjectURL(row.blob),
          source: "upload",
          addedAt: row.addedAt,
        }));
        db.close();
        resolve(tracks);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function deleteUploadedAudioBlob(id: string): Promise<void> {
  const db = await openMusicDb();
  if (!db) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
