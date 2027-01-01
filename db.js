// db.js - Kişisel Gym Koçu IndexedDB Katmanı
const DB_NAME = "GymCoachDB";
const DB_VERSION = 1;

const STORES = {
  LOGS: "logs",
  EXERCISES: "exercises",
  META: "meta"
};

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORES.LOGS)) {
        const logStore = db.createObjectStore(STORES.LOGS, { keyPath: "id" });
        logStore.createIndex("by_exercise", "exercise", { unique: false });
        logStore.createIndex("by_date", "date", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.EXERCISES)) {
        db.createObjectStore(STORES.EXERCISES, { keyPath: "key" });
      }

      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

async function getAllFromStore(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function replaceAllInStore(storeName, items) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.clear();
    items.forEach((item) => store.put(item));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getMeta(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.META, "readonly");
    const req = tx.objectStore(STORES.META).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => reject(req.error);
  });
}

async function setMeta(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.META, "readwrite");
    tx.objectStore(STORES.META).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(req.error);
  });
}

function normalizeExerciseKey(name) {
  return String(name || "").trim().toLowerCase();
}

window.GymDB = {
  async initAndMigrate(logsKey, exercisesKey) {
    await openDB();

    const migrated = await getMeta("migrated_v2");
    if (migrated) return;

    try {
      const oldLogsRaw = localStorage.getItem(logsKey);
      const oldExRaw = localStorage.getItem(exercisesKey);

      if (oldLogsRaw) {
        const parsedLogs = JSON.parse(oldLogsRaw);
        if (Array.isArray(parsedLogs) && parsedLogs.length > 0) {
          await this.saveLogs(parsedLogs);
        }
      }

      if (oldExRaw) {
        const parsedEx = JSON.parse(oldExRaw);
        if (Array.isArray(parsedEx) && parsedEx.length > 0) {
          await this.saveExercises(parsedEx);
        }
      }

      await setMeta("migrated_v2", true);
    } catch (err) {
      console.error("IndexedDB taşıma hatası:", err);
    }
  },

  async getLogs() {
    const rows = await getAllFromStore(STORES.LOGS);
    return rows.sort((a, b) => Number(a.id) - Number(b.id));
  },

  async saveLogs(logs) {
    const normalized = (Array.isArray(logs) ? logs : []).map((item, idx) => ({
      ...item,
      id: item.id ?? Date.now() + idx
    }));
    await replaceAllInStore(STORES.LOGS, normalized);
  },

  async getExercises() {
    const rows = await getAllFromStore(STORES.EXERCISES);
    return rows.map((r) => r.name).filter(Boolean);
  },

  async saveExercises(exercises) {
    const seen = new Set();
    const normalized = [];

    (Array.isArray(exercises) ? exercises : []).forEach((name) => {
      const clean = String(name || "").trim();
      const key = normalizeExerciseKey(clean);
      if (clean && !seen.has(key)) {
        seen.add(key);
        normalized.push({ key, name: clean });
      }
    });

    await replaceAllInStore(STORES.EXERCISES, normalized);
  }
};