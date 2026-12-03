const DATABASE_NAME = "sendwise-clip-draft-v1";
const STORE_NAME = "clips";
const MAX_AGE_MS = 7 * 86_400_000;

type StoredClip = {
  id: string;
  draftId: string;
  index: number;
  blob: Blob;
  name: string;
  type: string;
  lastModified: number;
  savedAt: number;
};

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Browser storage is unavailable."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error("Could not open browser storage."));
    request.onblocked = () => reject(new Error("Browser storage is busy."));
  });
}

function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore, resolve: (value: T) => void) => void): Promise<T> {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    const tx = database.transaction(STORE_NAME, mode);
    let result: T;
    tx.oncomplete = () => { database.close(); resolve(result); };
    tx.onerror = () => { database.close(); reject(tx.error || new Error("Browser storage failed.")); };
    tx.onabort = () => { database.close(); reject(tx.error || new Error("Browser storage was interrupted.")); };
    try { operation(tx.objectStore(STORE_NAME), (value) => { result = value; }); }
    catch (error) { tx.abort(); reject(error); }
  }));
}

export function saveClipDraft(draftId: string, index: number, file: File): Promise<void> {
  const record: StoredClip = {
    id: `${draftId}:${index}`, draftId, index, blob: file,
    name: file.name, type: file.type, lastModified: file.lastModified, savedAt: Date.now(),
  };
  return transaction<void>("readwrite", (store) => { store.put(record); });
}

export function removeClipDraft(draftId: string, index: number): Promise<void> {
  return transaction<void>("readwrite", (store) => { store.delete(`${draftId}:${index}`); });
}

export function clearClipDraft(draftId: string): Promise<void> {
  return transaction<void>("readwrite", (store) => {
    for (let index = 0; index < 6; index++) store.delete(`${draftId}:${index}`);
  });
}

export function loadClipDraft(draftId: string, count: number): Promise<Array<File | null>> {
  return transaction<Array<File | null>>("readwrite", (store, resolve) => {
    const files: Array<File | null> = Array(count).fill(null);
    let pending = count;
    for (let index = 0; index < count; index++) {
      const request = store.get(`${draftId}:${index}`);
      request.onsuccess = () => {
        const record = request.result as StoredClip | undefined;
        if (record) {
          if (record.savedAt > Date.now() - MAX_AGE_MS && record.blob instanceof Blob && typeof record.name === "string") {
            files[index] = new File([record.blob], record.name, { type: record.type, lastModified: record.lastModified });
          } else store.delete(`${draftId}:${index}`);
        }
        if (--pending === 0) resolve(files);
      };
    }
  });
}
