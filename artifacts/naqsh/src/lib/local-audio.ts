const DATABASE_NAME = "naqsh-local-recordings";
const STORE_NAME = "recordings";

type StoredRecording = {
  key: string;
  blob: Blob;
  fileName: string;
  recordingId?: string;
  transcript?: string;
  transcribedAt?: number;
};

function legacyRecordingId(key: string, recording: Pick<StoredRecording, "blob" | "fileName">) {
  return `legacy:${key}:${recording.fileName}:${recording.blob.type}:${recording.blob.size}`;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("المتصفح لا يدعم حفظ التسجيل محليًا."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذّر فتح التسجيل."));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = operation(transaction.objectStore(STORE_NAME));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () =>
      reject(request.error ?? new Error("تعذّر حفظ التسجيل."));
    transaction.oncomplete = () => { database.close(); resolve(result); };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("تعذّر حفظ التسجيل."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("لم يكتمل حفظ التسجيل؛ بقيت النسخة السابقة."));
    };
  });
}

export function saveLocalRecording(key: string, blob: Blob, fileName: string) {
  const recordingId = globalThis.crypto?.randomUUID?.()
    ?? `recording-${Date.now()}-${blob.size}`;
  return withStore("readwrite", (store) =>
    store.put({ key, blob, fileName, recordingId, transcript: "", transcribedAt: undefined } satisfies StoredRecording),
  ).then(() => recordingId);
}

export async function readLocalRecording(key: string) {
  const value = await withStore<StoredRecording | undefined>("readonly", (store) =>
    store.get(key),
  );
  if (!value) return null;
  return {
    blob: value.blob,
    fileName: value.fileName,
    recordingId: value.recordingId || legacyRecordingId(key, value),
    transcript: typeof value.transcript === "string" ? value.transcript : "",
    transcribed: typeof value.transcribedAt === "number",
  };
}

export async function saveLocalTranscript(
  key: string,
  recordingId: string,
  transcript: string,
) {
  const database = await openDatabase();
  return new Promise<boolean>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(key);
    let updated = false;
    request.onsuccess = () => {
      const existing = request.result as StoredRecording | undefined;
      if (!existing) return;
      const existingId = existing.recordingId || legacyRecordingId(key, existing);
      if (existingId !== recordingId) return;
      store.put({
        ...existing,
        recordingId,
        transcript,
        transcribedAt: existing.transcribedAt ?? Date.now(),
      } satisfies StoredRecording);
      updated = true;
    };
    transaction.oncomplete = () => { database.close(); resolve(updated); };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("تعذّر حفظ نص التسجيل."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("لم يكتمل حفظ نص التسجيل."));
    };
  });
}

export function deleteLocalRecording(key: string) {
  return withStore("readwrite", (store) => store.delete(key));
}

export async function moveLocalRecording(from: string, to: string) {
  if (from === to) return;
  const existing = await readLocalRecording(from);
  if (!existing) return;
  await withStore("readwrite", (store) => store.put({
    key: to,
    blob: existing.blob,
    fileName: existing.fileName,
    recordingId: existing.recordingId,
    transcript: existing.transcript,
    transcribedAt: existing.transcribed ? Date.now() : undefined,
  } satisfies StoredRecording));
  await deleteLocalRecording(from);
}
