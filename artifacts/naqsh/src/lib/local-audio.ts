const DATABASE_NAME = "naqsh-local-recordings";
const STORE_NAME = "recordings";

type StoredRecording = {
  key: string;
  blob: Blob;
  fileName: string;
};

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
  return withStore("readwrite", (store) =>
    store.put({ key, blob, fileName } satisfies StoredRecording),
  );
}

export async function readLocalRecording(key: string) {
  const value = await withStore<StoredRecording | undefined>("readonly", (store) =>
    store.get(key),
  );
  return value ? { blob: value.blob, fileName: value.fileName } : null;
}

export function deleteLocalRecording(key: string) {
  return withStore("readwrite", (store) => store.delete(key));
}

export async function moveLocalRecording(from: string, to: string) {
  if (from === to) return;
  const existing = await readLocalRecording(from);
  if (!existing) return;
  await saveLocalRecording(to, existing.blob, existing.fileName);
  await deleteLocalRecording(from);
}
