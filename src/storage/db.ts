import type { Briefing, Topic } from '../types/models';
import { createDemoBriefings, createStarterTopics } from '../data/demoData';

const DB_NAME = 'QuickNewsNowDB';
const DB_VERSION = 1;
const STORE_TOPICS = 'topics';
const STORE_BRIEFINGS = 'briefings';
const STORE_AUDIO = 'audioCache';
const SEEDED_FLAG = 'qnn_seeded_v1';

export interface CachedAudioEntry {
  briefingId: string;
  blob: Blob;
  mimeType: string;
  createdAt: string;
}

export interface BackupPayload {
  app: 'QuickNewsNow';
  version: 1;
  exportedAt: string;
  topics: Topic[];
  briefings: Briefing[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TOPICS)) {
        db.createObjectStore(STORE_TOPICS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BRIEFINGS)) {
        const briefingsStore = db.createObjectStore(STORE_BRIEFINGS, {
          keyPath: 'id',
        });
        briefingsStore.createIndex('byTopic', 'topicId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'briefingId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error abriendo IndexedDB'));
  });

  return dbPromise;
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Error en IndexedDB'));
      })
  );
}

export async function initDatabase(): Promise<{
  topics: Topic[];
  briefings: Briefing[];
}> {
  try {
    const existingTopics = await getAllTopics();
    const existingBriefings = await getAllBriefings();
    const alreadySeeded = localStorage.getItem(SEEDED_FLAG) === '1';

    if (!alreadySeeded && existingTopics.length === 0 && existingBriefings.length === 0) {
      const starterTopics = createStarterTopics();
      const demoBriefings = createDemoBriefings();

      for (const topic of starterTopics) {
        await saveTopic(topic);
      }
      for (const briefing of demoBriefings) {
        await saveBriefing(briefing);
      }
      localStorage.setItem(SEEDED_FLAG, '1');

      return {
        topics: sortTopics(starterTopics),
        briefings: sortBriefings(demoBriefings),
      };
    }

    localStorage.setItem(SEEDED_FLAG, '1');
    return {
      topics: sortTopics(existingTopics),
      briefings: sortBriefings(existingBriefings),
    };
  } catch {
    return {
      topics: sortTopics(createStarterTopics()),
      briefings: sortBriefings(createDemoBriefings()),
    };
  }
}

export function sortTopics(topics: Topic[]): Topic[] {
  return [...topics].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function sortBriefings(briefings: Briefing[]): Briefing[] {
  return [...briefings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getAllTopics(): Promise<Topic[]> {
  const items = await runTx<Topic[]>(STORE_TOPICS, 'readonly', (s) => s.getAll());
  return sortTopics(items ?? []);
}

export async function saveTopic(topic: Topic): Promise<Topic> {
  await runTx(STORE_TOPICS, 'readwrite', (s) => s.put(topic));
  return topic;
}

export async function deleteTopic(topicId: string): Promise<void> {
  await runTx(STORE_TOPICS, 'readwrite', (s) => s.delete(topicId));
}

export async function getAllBriefings(): Promise<Briefing[]> {
  const items = await runTx<Briefing[]>(STORE_BRIEFINGS, 'readonly', (s) =>
    s.getAll()
  );
  return sortBriefings(items ?? []);
}

export async function saveBriefing(briefing: Briefing): Promise<Briefing> {
  await runTx(STORE_BRIEFINGS, 'readwrite', (s) => s.put(briefing));
  return briefing;
}

export async function deleteBriefing(briefingId: string): Promise<void> {
  await runTx(STORE_BRIEFINGS, 'readwrite', (s) => s.delete(briefingId));
  await deleteCachedAudio(briefingId);
}

export async function getCachedAudio(
  briefingId: string
): Promise<CachedAudioEntry | undefined> {
  try {
    return await runTx<CachedAudioEntry | undefined>(
      STORE_AUDIO,
      'readonly',
      (s) => s.get(briefingId)
    );
  } catch {
    return undefined;
  }
}

export async function saveCachedAudio(entry: CachedAudioEntry): Promise<void> {
  await runTx(STORE_AUDIO, 'readwrite', (s) => s.put(entry));
}

export async function deleteCachedAudio(briefingId: string): Promise<void> {
  try {
    await runTx(STORE_AUDIO, 'readwrite', (s) => s.delete(briefingId));
  } catch {
    // ignore
  }
}

export async function clearAudioCache(): Promise<void> {
  await runTx(STORE_AUDIO, 'readwrite', (s) => s.clear());
  const briefings = await getAllBriefings();
  for (const b of briefings) {
    if (b.hasHdAudio) {
      await saveBriefing({ ...b, hasHdAudio: false });
    }
  }
}

export async function exportBackupJson(): Promise<string> {
  const [topics, briefings] = await Promise.all([
    getAllTopics(),
    getAllBriefings(),
  ]);
  const payload: BackupPayload = {
    app: 'QuickNewsNow',
    version: 1,
    exportedAt: new Date().toISOString(),
    topics,
    briefings,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(jsonText: string): Promise<{
  topicsCount: number;
  briefingsCount: number;
}> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (parsed.app !== 'QuickNewsNow' || !Array.isArray(parsed.topics) || !Array.isArray(parsed.briefings)) {
    throw new Error('El archivo no corresponde a un respaldo válido de QuickNewsNow.');
  }

  for (const topic of parsed.topics) {
    if (topic && typeof topic.id === 'string' && typeof topic.title === 'string') {
      await saveTopic(topic);
    }
  }
  for (const briefing of parsed.briefings) {
    if (briefing && typeof briefing.id === 'string' && typeof briefing.topicId === 'string') {
      await saveBriefing({ ...briefing, hasHdAudio: false });
    }
  }

  return {
    topicsCount: parsed.topics.length,
    briefingsCount: parsed.briefings.length,
  };
}
