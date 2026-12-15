const DB_NAME = "ScreenRecorderStudioDB";
const DB_VERSION = 1;
const STORE_CHUNKS = "active_chunks";
const STORE_SESSIONS = "active_sessions";
const STORE_RECORDINGS = "recordings";

class StorageService {
  #dbPromise = null;

  async #getDb() {
    if (this.#dbPromise) return this.#dbPromise;
    this.#dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
          const chunkStore = db.createObjectStore(STORE_CHUNKS, {
            keyPath: "id",
            autoIncrement: true,
          });
          chunkStore.createIndex("bySession", "sessionId", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: "sessionId" });
        }
        if (!db.objectStoreNames.contains(STORE_RECORDINGS)) {
          const recStore = db.createObjectStore(STORE_RECORDINGS, {
            keyPath: "id",
          });
          recStore.createIndex("byCreatedAt", "createdAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.#dbPromise;
  }

  async startSession(session) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, "readwrite");
      tx.objectStore(STORE_SESSIONS).put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async appendChunk(sessionId, blob) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readwrite");
      tx.objectStore(STORE_CHUNKS).add({
        sessionId,
        blob,
        ts: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async clearSession(sessionId) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_SESSIONS, STORE_CHUNKS], "readwrite");
      tx.objectStore(STORE_SESSIONS).delete(sessionId);
      const index = tx.objectStore(STORE_CHUNKS).index("bySession");
      const req = index.openKeyCursor(IDBKeyRange.only(sessionId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          tx.objectStore(STORE_CHUNKS).delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getRecoverableSessions() {
    const db = await this.#getDb();
    const sessions = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, "readonly");
      const req = tx.objectStore(STORE_SESSIONS).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    const results = [];
    for (const session of sessions) {
      const chunks = await this.#getSessionChunks(session.sessionId);
      if (chunks.length > 0) {
        const totalSize = chunks.reduce((sum, c) => sum + (c.blob?.size || 0), 0);
        results.push({
          ...session,
          chunkCount: chunks.length,
          totalSize,
        });
      } else {
        await this.clearSession(session.sessionId);
      }
    }
    return results.sort((a, b) => b.startedAt - a.startedAt);
  }

  async #getSessionChunks(sessionId) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readonly");
      const index = tx.objectStore(STORE_CHUNKS).index("bySession");
      const req = index.getAll(IDBKeyRange.only(sessionId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async recoverSessionAsBlob(sessionId) {
    const db = await this.#getDb();
    const session = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, "readonly");
      const req = tx.objectStore(STORE_SESSIONS).get(sessionId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    const chunks = await this.#getSessionChunks(sessionId);
    if (!chunks.length) return null;
    const blobs = chunks.map((c) => c.blob);
    const mimeType = session?.mimeType || blobs[0]?.type || "video/webm";
    return {
      blob: new Blob(blobs, { type: mimeType }),
      session,
    };
  }

  async saveRecording(record) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECORDINGS, "readwrite");
      tx.objectStore(STORE_RECORDINGS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async listRecordings() {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECORDINGS, "readonly");
      const req = tx.objectStore(STORE_RECORDINGS).getAll();
      req.onsuccess = () => {
        const items = (req.result || []).sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async deleteRecording(id) {
    const db = await this.#getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECORDINGS, "readwrite");
      tx.objectStore(STORE_RECORDINGS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const storageService = new StorageService();
