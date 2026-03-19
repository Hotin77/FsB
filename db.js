const DB_NAME = "filmassist";
const DB_VERSION = 1;

/**
 * Schema (v1)
 * - projects: { id, name, createdAt, updatedAt, activeScriptId? }
 * - scripts: { id, projectId, title, rawText, createdAt, updatedAt }
 * - scenes: { id, projectId, scriptId, idx, heading, location, timeOfDay, rawBlock, notes, createdAt, updatedAt }
 * - elements: { id, projectId, sceneId, type, name, notes, createdAt, updatedAt }
 * - shots: { id, projectId, sceneId, shotId, description, size, angle, movement, notes, createdAt, updatedAt }
 * - shootDays: { id, projectId, dayNumber, dateISO, location, notes, createdAt, updatedAt }
 * - shootDayScenes: { id, projectId, shootDayId, sceneId, orderIdx, createdAt }
 * - callSheets: { id, projectId, shootDayId, callTime, crewCallTime, weather, notes, createdAt, updatedAt }
 */

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;

      const projects = db.createObjectStore("projects", { keyPath: "id" });
      projects.createIndex("updatedAt", "updatedAt");

      const scripts = db.createObjectStore("scripts", { keyPath: "id" });
      scripts.createIndex("projectId", "projectId");

      const scenes = db.createObjectStore("scenes", { keyPath: "id" });
      scenes.createIndex("projectId", "projectId");
      scenes.createIndex("scriptId", "scriptId");
      scenes.createIndex("sceneKey", ["projectId", "idx"], { unique: false });

      const elements = db.createObjectStore("elements", { keyPath: "id" });
      elements.createIndex("projectId", "projectId");
      elements.createIndex("sceneId", "sceneId");
      elements.createIndex("type", "type");

      const shots = db.createObjectStore("shots", { keyPath: "id" });
      shots.createIndex("projectId", "projectId");
      shots.createIndex("sceneId", "sceneId");

      const shootDays = db.createObjectStore("shootDays", { keyPath: "id" });
      shootDays.createIndex("projectId", "projectId");
      shootDays.createIndex("dayNumber", ["projectId", "dayNumber"], { unique: true });

      const shootDayScenes = db.createObjectStore("shootDayScenes", { keyPath: "id" });
      shootDayScenes.createIndex("projectId", "projectId");
      shootDayScenes.createIndex("shootDayId", "shootDayId");
      shootDayScenes.createIndex("sceneId", "sceneId");
      shootDayScenes.createIndex("dayScene", ["shootDayId", "sceneId"], { unique: true });

      const callSheets = db.createObjectStore("callSheets", { keyPath: "id" });
      callSheets.createIndex("projectId", "projectId");
      callSheets.createIndex("shootDayId", "shootDayId");
    };
  });
}

function tx(db, storeNames, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    const stores = Array.isArray(storeNames)
      ? storeNames.reduce((acc, n) => ((acc[n] = t.objectStore(n)), acc), {})
      : { [storeNames]: t.objectStore(storeNames) };
    const out = fn(stores, t);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error || new Error("Transaction failed"));
    t.onabort = () => reject(t.error || new Error("Transaction aborted"));
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

export async function dbGetAll(storeName, indexName, indexValue) {
  const db = await openDb();
  return tx(db, storeName, "readonly", (s) => {
    const store = s[storeName];
    if (indexName) {
      return reqToPromise(store.index(indexName).getAll(indexValue));
    }
    return reqToPromise(store.getAll());
  });
}

export async function dbGet(storeName, id) {
  const db = await openDb();
  return tx(db, storeName, "readonly", (s) => reqToPromise(s[storeName].get(id)));
}

export async function dbPut(storeName, obj) {
  const db = await openDb();
  return tx(db, storeName, "readwrite", (s) => reqToPromise(s[storeName].put(obj)));
}

export async function dbDelete(storeName, id) {
  const db = await openDb();
  return tx(db, storeName, "readwrite", (s) => reqToPromise(s[storeName].delete(id)));
}

export async function dbClearStore(storeName) {
  const db = await openDb();
  return tx(db, storeName, "readwrite", (s) => reqToPromise(s[storeName].clear()));
}

export async function dbBulkPut(storeName, objs) {
  const db = await openDb();
  return tx(db, storeName, "readwrite", (s) => {
    const store = s[storeName];
    for (const o of objs) store.put(o);
  });
}

export async function dbExportProject(projectId) {
  const [projects, scripts, scenes, elements, shots, shootDays, shootDayScenes, callSheets] =
    await Promise.all([
      dbGetAll("projects"),
      dbGetAll("scripts", "projectId", projectId),
      dbGetAll("scenes", "projectId", projectId),
      dbGetAll("elements", "projectId", projectId),
      dbGetAll("shots", "projectId", projectId),
      dbGetAll("shootDays", "projectId", projectId),
      dbGetAll("shootDayScenes", "projectId", projectId),
      dbGetAll("callSheets", "projectId", projectId)
    ]);
  const project = projects.find((p) => p.id === projectId) || null;
  return {
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    project,
    scripts,
    scenes,
    elements,
    shots,
    shootDays,
    shootDayScenes,
    callSheets
  };
}

export async function dbImportProject(payload) {
  if (!payload?.project?.id) throw new Error("Invalid import payload (missing project)");
  const now = Date.now();
  const project = { ...payload.project, updatedAt: now };

  await dbPut("projects", project);
  await dbBulkPut("scripts", payload.scripts || []);
  await dbBulkPut("scenes", payload.scenes || []);
  await dbBulkPut("elements", payload.elements || []);
  await dbBulkPut("shots", payload.shots || []);
  await dbBulkPut("shootDays", payload.shootDays || []);
  await dbBulkPut("shootDayScenes", payload.shootDayScenes || []);
  await dbBulkPut("callSheets", payload.callSheets || []);
  return project.id;
}

