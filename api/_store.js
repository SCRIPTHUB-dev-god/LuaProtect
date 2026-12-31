// Database save system for luau-pro.
//
// Data lama tetap dibaca dari:
//   projects/{projectId}/meta.json
//   loaders/{proId}/meta.json
//   loaders/{proId}/main-{mainId}.lua
//
// Save baru tidak menimpa isi lama di path yang sama. Setiap save menulis
// versi baru yang tidak berubah lagi:
//   database/projects/{projectId}/versions/{version}.json
//   database/loaders/{proId}/versions/{version}.json
//
// Manggil isi selalu mengambil versi paling baru. meta.json cuma index,
// jadi kalau meta masih kebaca versi lama, isi loader tetap versi terbaru.
import { createHash } from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import { inviteId } from "./_shared.js";

const PROJECT_TYPES = ["universal", "one", "multi"];
const FALLBACK_TYPES = ["kick", "notif", "print", "warn"];
const ENABLE_PRINT_OFF_MARKER = "--[[luau-pro-enable-print:false]]";

function blobAccess() {
  return process.env.BLOB_ACCESS === "public" ? "public" : "private";
}

function assertStorage() {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
    const error = new Error(
      "Storage is not connected. Connect a private Blob store to this project, then redeploy."
    );
    error.statusCode = 500;
    throw error;
  }
}

function fail(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function streamToText(stream) {
  if (typeof stream === "string") return stream;
  if (stream && typeof stream.getReader === "function") {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readText(pathname) {
  if (!pathname) return null;
  const result = await get(pathname, {
    access: blobAccess(),
    useCache: false,
  });
  if (!result || result.statusCode === 404 || !result.stream) return null;
  return streamToText(result.stream);
}

async function listAll(prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, limit: 1000, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

async function writeText(pathname, text, allowOverwrite) {
  await put(pathname, text, {
    access: blobAccess(),
    allowOverwrite,
    contentType: pathname.endsWith(".json")
      ? "application/json; charset=utf-8"
      : "text/plain; charset=utf-8",
  });
}

async function deleteFolder(prefix) {
  const blobs = await listAll(prefix);
  const pathnames = blobs.map((blob) => blob.pathname);
  if (pathnames.length) await del(pathnames);
}

async function nextVersionId(kind, id) {
  const blobs = await listAll("database/" + kind + "/" + id + "/versions/");
  let latestStamp = 0n;
  for (const blob of blobs) {
    const version = blob.pathname.split("/").pop().replace(/\.json$/, "");
    const stamp = version.split("-")[0];
    if (/^\d+$/.test(stamp) && BigInt(stamp) > latestStamp) {
      latestStamp = BigInt(stamp);
    }
  }
  let candidate = BigInt(
    new Date().toISOString().replace(/\D/g, "").slice(0, 17)
  );
  if (candidate <= latestStamp) candidate = latestStamp + 1n;
  return candidate.toString().padStart(17, "0") + "-" + inviteId(10);
}

function sourceHash(source) {
  return createHash("sha256").update(String(source), "utf8").digest("hex");
}

export function normalizeProjectSettings(input = {}, existing = {}) {
  let type = input.type ?? existing.type ?? "universal";
  if (!PROJECT_TYPES.includes(type)) {
    throw fail(400, "Project type is not valid.");
  }

  let rawPlaceIds = input.placeIds ?? existing.placeIds ?? [];
  if (input.placeId !== undefined) rawPlaceIds = [input.placeId];
  if (!Array.isArray(rawPlaceIds)) rawPlaceIds = [rawPlaceIds];

  const placeIds = [
    ...new Set(
      rawPlaceIds.map((value) => String(value ?? "").trim()).filter(Boolean)
    ),
  ];
  for (const placeId of placeIds) {
    if (!/^\d+$/.test(placeId)) {
      throw fail(400, "Place ID can only use numbers.");
    }
  }

  if (type === "multi" && placeIds.length === 0) type = "universal";
  if (type === "universal") placeIds.length = 0;
  if (type === "one" && placeIds.length !== 1) {
    throw fail(400, "Place ID is required for One Game.");
  }

  const fallbackType = input.fallbackType ?? existing.fallbackType ?? "kick";
  if (!FALLBACK_TYPES.includes(fallbackType)) {
    throw fail(400, "Fallback type is not valid.");
  }
  const fallbackText =
    String(input.fallbackText ?? existing.fallbackText ?? "")
      .trim()
      .slice(0, 500) || "This game is not supported.";

  return { type, placeIds, fallbackType, fallbackText };
}

function normalizeProjectMeta(meta, pathname) {
  const folderId = pathname.split("/")[1] || meta.id;
  return {
    ...meta,
    id: meta.id || folderId,
    name: meta.name || "Untitled project",
    type: meta.type || "universal",
    placeIds: Array.isArray(meta.placeIds) ? meta.placeIds.map(String) : [],
    fallbackType: meta.fallbackType || "kick",
    fallbackText: meta.fallbackText || "",
    keyless: meta.keyless !== false,
    createdAt: meta.createdAt || null,
    updatedAt: meta.updatedAt || meta.createdAt || null,
  };
}

function normalizeLoaderMeta(meta, pathname) {
  const folderId = pathname.split("/")[1] || meta.proId || meta.id;
  const placeIds = Array.isArray(meta.placeIds)
    ? meta.placeIds.map(String)
    : [];
  return {
    ...meta,
    id: meta.proId || meta.id || folderId,
    proId: meta.proId || null,
    mainId: meta.mainId || null,
    projectId: meta.projectId || null,
    name: meta.name || "Untitled loader",
    type: meta.type || "universal",
    supportAll:
      meta.supportAll === undefined ? placeIds.length === 0 : Boolean(meta.supportAll),
    placeIds,
    fallbackType: meta.fallbackType || "kick",
    fallbackText: meta.fallbackText || "",
    enablePrint: meta.enablePrint !== false,
    sourcePath: meta.sourcePath || "loaders/" + folderId + "/main.lua",
    createdAt: meta.createdAt || null,
    updatedAt: meta.updatedAt || meta.createdAt || null,
  };
}

function projectFromLegacy(loader) {
  return {
    version: 6,
    id: loader.proId || loader.id,
    name: loader.name || "Untitled project",
    type: loader.type || "universal",
    placeIds: Array.isArray(loader.placeIds) ? loader.placeIds.map(String) : [],
    fallbackType: loader.fallbackType || "kick",
    fallbackText: loader.fallbackText || "",
    keyless: true,
    createdAt: loader.createdAt || null,
    updatedAt: loader.updatedAt || loader.createdAt || null,
    legacy: true,
  };
}

function pseudoLoaderFromLegacy(loader) {
  const project = projectFromLegacy(loader);
  return {
    ...loader,
    id: loader.proId || loader.id,
    projectId: project.id,
    supportAll: true,
    placeIds: project.placeIds,
    fallbackType: project.fallbackType,
    fallbackText: project.fallbackText,
    legacy: true,
  };
}

async function readJsonPath(pathname) {
  const text = await readText(pathname);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readMetaBlobs(blobs, normalize) {
  const metaBlobs = blobs.filter((blob) => blob.pathname.endsWith("/meta.json"));
  const items = await Promise.all(
    metaBlobs.map(async (blob) => {
      const meta = await readJsonPath(blob.pathname);
      return meta ? normalize(meta, blob.pathname) : null;
    })
  );
  return items.filter(Boolean);
}

function latestVersionPathById(blobs) {
  const latest = new Map();
  for (const blob of blobs) {
    const parts = blob.pathname.split("/");
    if (parts.length !== 5 || parts[3] !== "versions") continue;
    if (!parts[4].endsWith(".json")) continue;
    const id = parts[2];
    const version = parts[4].slice(0, -5);
    const current = latest.get(id);
    if (!current || version > current.version) {
      latest.set(id, { version, pathname: blob.pathname });
    }
  }
  return latest;
}

async function pruneOldVersions(kind, id, keep = 3) {
  const prefix = "database/" + kind + "/" + id + "/versions/";
  const blobs = await listAll(prefix);
  const versions = blobs
    .filter((blob) => blob.pathname.endsWith(".json"))
    .sort((a, b) => b.pathname.localeCompare(a.pathname));
  const oldPathnames = versions.slice(keep).map((blob) => blob.pathname);
  if (oldPathnames.length) await del(oldPathnames);
}

async function loadDatabase() {
  assertStorage();

  const [projectBlobs, loaderBlobs, projectVersionBlobs, loaderVersionBlobs] =
    await Promise.all([
      listAll("projects/"),
      listAll("loaders/"),
      listAll("database/projects/"),
      listAll("database/loaders/"),
    ]);

  const [projectMetas, loaderMetas] = await Promise.all([
    readMetaBlobs(projectBlobs, normalizeProjectMeta),
    readMetaBlobs(loaderBlobs, normalizeLoaderMeta),
  ]);

  const latestProjectVersion = latestVersionPathById(projectVersionBlobs);
  const latestLoaderVersion = latestVersionPathById(loaderVersionBlobs);

  const projectsById = new Map();
  for (const meta of projectMetas) projectsById.set(meta.id, meta);

  const staleProjects = [...latestProjectVersion.entries()].filter(
    ([id, latest]) => projectsById.get(id)?.sourceVersion !== latest.version
  );
  await Promise.all(
    staleProjects.map(async ([id, latest]) => {
      const record = await readJsonPath(latest.pathname);
      if (!record) return;
      const base = projectsById.get(id) || {};
      projectsById.set(
        id,
        normalizeProjectMeta(
          {
            ...base,
            ...(record.project || {}),
            id,
            sourceVersion: record.version || latest.version,
            updatedAt: record.createdAt || record.project?.updatedAt,
          },
          "projects/" + id + "/meta.json"
        )
      );
    })
  );

  const loadersById = new Map();
  const sourceByLoaderId = new Map();
  for (const meta of loaderMetas) {
    loadersById.set(meta.proId || meta.id, meta);
  }

  const staleLoaders = [...latestLoaderVersion.entries()].filter(
    ([id, latest]) => loadersById.get(id)?.sourceVersion !== latest.version
  );
  await Promise.all(
    staleLoaders.map(async ([id, latest]) => {
      const record = await readJsonPath(latest.pathname);
      if (!record) return;
      const base = loadersById.get(id) || {};
      const loader = normalizeLoaderMeta(
        {
          ...base,
          ...(record.loader || {}),
          id,
          proId: id,
          sourcePath: latest.pathname,
          sourceVersion: record.version || latest.version,
          sourceVersionPath: latest.pathname,
          sourceHash: record.sourceHash || null,
          sourceLength: record.sourceLength ?? null,
          updatedAt: record.createdAt || record.loader?.updatedAt,
        },
        "loaders/" + id + "/meta.json"
      );
      loadersById.set(id, loader);
      if (typeof record.source === "string") {
        sourceByLoaderId.set(id, record.source);
      }
    })
  );

  let loaders = [...loadersById.values()];
  const legacyLoaders = loaders.filter((loader) => !loader.projectId);
  for (const legacyLoader of legacyLoaders) {
    const project = projectFromLegacy(legacyLoader);
    if (!projectsById.has(project.id)) {
      projectsById.set(project.id, project);
    }
  }
  loaders = loaders.map((loader) =>
    loader.projectId ? loader : pseudoLoaderFromLegacy(loader)
  );

  const projects = [...projectsById.values()].map((project) => ({
    ...project,
    loaders: loaders.filter((loader) => loader.projectId === project.id),
  }));

  const byCreatedDesc = (a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  projects.sort(byCreatedDesc);
  loaders.sort(byCreatedDesc);

  return { projects, loaders, sourceByLoaderId };
}

async function writeProjectVersion(project) {
  const version = await nextVersionId("projects", project.id);
  const now = new Date().toISOString();
  const savedProject = {
    ...project,
    version: 6,
    sourceVersion: version,
    updatedAt: now,
    createdAt: project.createdAt || now,
  };
  delete savedProject.loaders;
  delete savedProject.legacy;

  const versionPath =
    "database/projects/" + savedProject.id + "/versions/" + version + ".json";
  await writeText(
    versionPath,
    JSON.stringify(
      {
        kind: "project",
        version,
        id: savedProject.id,
        project: savedProject,
        createdAt: now,
      },
      null,
      2
    ),
    false
  );

  const verifyText = await readText(versionPath);
  const verifyRecord = verifyText ? JSON.parse(verifyText) : null;
  if (!verifyRecord || verifyRecord.version !== version) {
    throw fail(500, "Save verification failed for project.");
  }

  await writeText(
    "projects/" + savedProject.id + "/meta.json",
    JSON.stringify(savedProject, null, 2),
    true
  );
  await pruneOldVersions("projects", savedProject.id);
  return savedProject;
}

async function writeLoaderVersion(loader, source) {
  const version = await nextVersionId("loaders", loader.proId);
  const now = new Date().toISOString();
  const versionPath =
    "database/loaders/" + loader.proId + "/versions/" + version + ".json";
  const hash = sourceHash(source);
  const savedLoader = {
    ...loader,
    version: 6,
    id: loader.proId,
    sourcePath: versionPath,
    sourceVersion: version,
    sourceVersionPath: versionPath,
    sourceHash: hash,
    sourceLength: Buffer.byteLength(String(source), "utf8"),
    updatedAt: now,
    createdAt: loader.createdAt || now,
  };
  delete savedLoader.legacy;
  delete savedLoader.keys;

  await writeText(
    versionPath,
    JSON.stringify(
      {
        kind: "loader",
        version,
        id: savedLoader.proId,
        proId: savedLoader.proId,
        loader: savedLoader,
        source: String(source),
        sourceHash: hash,
        sourceLength: savedLoader.sourceLength,
        createdAt: now,
      },
      null,
      2
    ),
    false
  );

  const verifyText = await readText(versionPath);
  const verifyRecord = verifyText ? JSON.parse(verifyText) : null;
  if (
    !verifyRecord ||
    verifyRecord.version !== version ||
    verifyRecord.source !== String(source) ||
    verifyRecord.sourceHash !== hash
  ) {
    throw fail(500, "Save verification failed for main.lua.");
  }

  await writeText(
    "loaders/" + savedLoader.proId + "/meta.json",
    JSON.stringify(savedLoader, null, 2),
    true
  );
  await pruneOldVersions("loaders", savedLoader.proId);
  return savedLoader;
}

function usedIds(database, exceptProjectId = null, exceptLoaderId = null) {
  const ids = new Set();
  for (const project of database.projects) {
    if (project.id !== exceptProjectId) ids.add(project.id);
  }
  for (const loader of database.loaders) {
    if ((loader.proId || loader.id) === exceptLoaderId) continue;
    if (loader.id) ids.add(loader.id);
    if (loader.proId) ids.add(loader.proId);
    if (loader.mainId) ids.add(loader.mainId);
  }
  return ids;
}

function cleanCustomId(customId, currentId) {
  if (
    customId === undefined ||
    customId === null ||
    String(customId).trim() === ""
  ) {
    return currentId;
  }
  const nextId = String(customId).trim();
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(nextId)) {
    throw fail(400, "Custom ID can only use 3-32 letters, numbers, - and _.");
  }
  return nextId;
}

async function readStoredSource(loader, database = null) {
  if (!loader) return null;
  const loaderId = loader.proId || loader.id;
  if (database?.sourceByLoaderId?.has(loaderId)) {
    return database.sourceByLoaderId.get(loaderId);
  }
  const pathname = loader.sourceVersionPath || loader.sourcePath;
  const text = await readText(pathname);
  if (typeof text === "string") {
    if (pathname && pathname.endsWith(".json")) {
      try {
        const record = JSON.parse(text);
        if (typeof record.source === "string") return record.source;
      } catch {
        return null;
      }
    }
    return text;
  }
  const fresh = database || (await loadDatabase());
  return fresh.sourceByLoaderId.get(loaderId) ?? null;
}

export async function listProjects() {
  const database = await loadDatabase();
  return database.projects;
}

export async function getProjectById(id) {
  const database = await loadDatabase();
  return database.projects.find((project) => project.id === id) || null;
}

export async function createProject(input = {}) {
  const database = await loadDatabase();
  const name = String(input.name || "").trim();
  if (!name) throw fail(400, "Project name is required.");
  const settings = normalizeProjectSettings(input);
  const ids = usedIds(database);
  let id = inviteId(20);
  while (ids.has(id)) id = inviteId(20);
  const now = new Date().toISOString();
  const project = await writeProjectVersion({
    version: 6,
    id,
    name,
    ...settings,
    keyless: input.keyless !== false,
    createdAt: now,
    updatedAt: now,
  });
  return { ...project, loaders: [] };
}

export async function updateProject(id, input = {}) {
  const database = await loadDatabase();
  const project = database.projects.find((item) => item.id === id) || null;
  if (!project) throw fail(404, "Project not found.");

  const nextId = cleanCustomId(input.customId, project.id);
  if (nextId !== project.id && usedIds(database, project.id).has(nextId)) {
    throw fail(409, "Custom ID is already used.");
  }

  const name =
    input.name === undefined ? project.name : String(input.name || "").trim();
  if (!name) throw fail(400, "Project name is required.");
  const settings = normalizeProjectSettings(input, project);
  const savedProject = await writeProjectVersion({
    ...project,
    id: nextId,
    name,
    ...settings,
    keyless: input.keyless === undefined ? project.keyless !== false : Boolean(input.keyless),
  });

  if (nextId !== project.id) {
    const projectLoaders = database.loaders.filter(
      (loader) => loader.projectId === project.id && !loader.legacy
    );
    for (const loader of projectLoaders) {
      const source = await readStoredSource(loader, database);
      if (typeof source !== "string") {
        throw fail(404, "main.lua not found for loader " + loader.name + ".");
      }
      await writeLoaderVersion(
        {
          ...loader,
          projectId: nextId,
          fallbackType: savedProject.fallbackType,
          fallbackText: savedProject.fallbackText,
        },
        source
      );
    }
    await deleteFolder("projects/" + project.id + "/");
    await deleteFolder("database/projects/" + project.id + "/");
  }

  const fresh = await loadDatabase();
  return (
    fresh.projects.find((item) => item.id === nextId) || {
      ...savedProject,
      loaders: [],
    }
  );
}

export async function deleteProject(id) {
  const database = await loadDatabase();
  const project = database.projects.find((item) => item.id === id) || null;
  if (!project) throw fail(404, "Project not found.");

  const projectLoaders = database.loaders.filter(
    (loader) => loader.projectId === project.id
  );
  for (const loader of projectLoaders) {
    await deleteFolder("loaders/" + (loader.proId || loader.id) + "/");
    await deleteFolder("database/loaders/" + (loader.proId || loader.id) + "/");
  }
  await deleteFolder("projects/" + project.id + "/");
  await deleteFolder("database/projects/" + project.id + "/");
  return project;
}

export async function listLoaders() {
  const database = await loadDatabase();
  return database.loaders;
}

function normalizeLoaderSupport(input, existing, project) {
  const projectPlaceIds = Array.isArray(project?.placeIds)
    ? project.placeIds.map(String)
    : [];
  let supportAll =
    input.supportAll === undefined
      ? existing?.supportAll
      : Boolean(input.supportAll);
  let placeIds =
    input.placeIds === undefined
      ? [...(existing?.placeIds || [])]
      : Array.isArray(input.placeIds)
        ? input.placeIds.map(String)
        : [String(input.placeIds)];

  if (!project || project.type === "universal" || projectPlaceIds.length === 0) {
    return { supportAll: true, placeIds: [] };
  }
  if (supportAll === undefined) {
    supportAll = placeIds.length === 0 || placeIds.length === projectPlaceIds.length;
  }
  placeIds = [...new Set(placeIds.filter((placeId) => projectPlaceIds.includes(placeId)))];
  if (supportAll) placeIds = [...projectPlaceIds];
  if (!supportAll && placeIds.length === 0) {
    throw fail(400, "Select at least one supported game.");
  }
  return { supportAll: Boolean(supportAll), placeIds };
}

export async function createLoader(input = {}) {
  const database = await loadDatabase();
  const projectId = String(input.projectId || "");
  let project = database.projects.find((item) => item.id === projectId) || null;
  if (!project) throw fail(404, "Project not found.");
  if (project.legacy) {
    project = await writeProjectVersion(projectFromLegacy(
      database.loaders.find((loader) => loader.legacy && loader.projectId === project.id) || project
    ));
  }

  const name = String(input.name || "").trim();
  const source = String(input.source ?? input.main ?? input.mainLua ?? "");
  if (!name) throw fail(400, "Loader name is required.");
  if (!source.trim()) throw fail(400, "main.lua is required.");

  const support = normalizeLoaderSupport(input, null, project);
  const ids = usedIds(database);
  let proId = inviteId(20);
  while (ids.has(proId)) proId = inviteId(20);
  let mainId = inviteId(20);
  while (mainId === proId || ids.has(mainId)) mainId = inviteId(20);

  const now = new Date().toISOString();
  return writeLoaderVersion(
    {
      version: 6,
      id: proId,
      proId,
      mainId,
      projectId: project.id,
      name,
      ...support,
      fallbackType: project.fallbackType,
      fallbackText: project.fallbackText,
      enablePrint:
        input.enablePrint === undefined
          ? !source.startsWith(ENABLE_PRINT_OFF_MARKER)
          : Boolean(input.enablePrint),
      createdAt: now,
      updatedAt: now,
    },
    source
  );
}

export async function updateLoader(id, input = {}) {
  const database = await loadDatabase();
  const loader =
    database.loaders.find((item) => item.proId === id) ||
    database.loaders.find((item) => item.id === id) ||
    null;
  if (!loader) throw fail(404, "Loader not found.");
  if (!loader.proId || !loader.mainId) {
    throw fail(400, "This loader uses an old format. Publish it again first.");
  }

  const nextProId = cleanCustomId(input.customId, loader.proId);
  const onlyCustomId =
    input.name === undefined &&
    input.source === undefined &&
    input.main === undefined &&
    input.mainLua === undefined &&
    input.supportAll === undefined &&
    input.placeIds === undefined &&
    input.enablePrint === undefined;
  if (loader.legacy && onlyCustomId && nextProId === loader.proId) {
    return loader;
  }
  if (
    nextProId !== loader.proId &&
    usedIds(database, null, loader.proId).has(nextProId)
  ) {
    throw fail(409, "Custom ID is already used.");
  }

  let project =
    database.projects.find((item) => item.id === (input.projectId || loader.projectId)) ||
    null;
  if (!project && loader.legacy) project = projectFromLegacy(loader);
  if (!project) throw fail(404, "Project not found.");

  const splittingLegacy = Boolean(loader.legacy && nextProId !== loader.proId);
  if (splittingLegacy) {
    project = await writeProjectVersion(projectFromLegacy(loader));
  }

  const name =
    input.name === undefined ? loader.name : String(input.name || "").trim();
  if (!name) throw fail(400, "Loader name is required.");

  const inputSource = input.source ?? input.main ?? input.mainLua;
  const hasNewSource = typeof inputSource === "string" && inputSource.trim() !== "";
  const source = hasNewSource
    ? inputSource
    : await readStoredSource(loader, database);
  if (typeof source !== "string" || source === "") {
    throw fail(404, "main.lua not found.");
  }

  const support = normalizeLoaderSupport(input, loader, project);
  const keepLegacy = Boolean(loader.legacy && nextProId === loader.proId);
  const savedLoader = await writeLoaderVersion(
    {
      ...loader,
      id: nextProId,
      proId: nextProId,
      projectId: keepLegacy ? null : project.id,
      name,
      ...support,
      type: keepLegacy ? project.type : loader.type,
      fallbackType: project.fallbackType,
      fallbackText: project.fallbackText,
      enablePrint:
        input.enablePrint === undefined
          ? loader.enablePrint !== false &&
            !String(source).startsWith(ENABLE_PRINT_OFF_MARKER)
          : Boolean(input.enablePrint),
    },
    source
  );

  if (nextProId !== loader.proId) {
    await deleteFolder("loaders/" + loader.proId + "/");
    await deleteFolder("database/loaders/" + loader.proId + "/");
  }

  if (keepLegacy) {
    return pseudoLoaderFromLegacy({ ...savedLoader, projectId: null });
  }
  return savedLoader;
}

export async function deleteLoader(id) {
  const database = await loadDatabase();
  const loader =
    database.loaders.find((item) => item.proId === id) ||
    database.loaders.find((item) => item.id === id) ||
    null;
  if (!loader) throw fail(404, "Loader not found.");
  await deleteFolder("loaders/" + (loader.proId || loader.id) + "/");
  await deleteFolder("database/loaders/" + (loader.proId || loader.id) + "/");
  return loader;
}

export async function getLoader(id) {
  assertStorage();
  const loaderId = String(id || "");
  if (/^[A-Za-z0-9_-]+$/.test(loaderId)) {
    const [meta, versionBlobs] = await Promise.all([
      readJsonPath("loaders/" + loaderId + "/meta.json"),
      listAll("database/loaders/" + loaderId + "/versions/"),
    ]);
    const latest = latestVersionPathById(versionBlobs).get(loaderId) || null;
    if (meta || latest) {
      let loader = meta
        ? normalizeLoaderMeta(meta, "loaders/" + loaderId + "/meta.json")
        : null;
      if (latest && loader?.sourceVersion !== latest.version) {
        const record = await readJsonPath(latest.pathname);
        if (record) {
          loader = normalizeLoaderMeta(
            {
              ...(loader || {}),
              ...(record.loader || {}),
              id: loaderId,
              proId: loaderId,
              sourcePath: latest.pathname,
              sourceVersion: record.version || latest.version,
              sourceVersionPath: latest.pathname,
              sourceHash: record.sourceHash || null,
              sourceLength: record.sourceLength ?? null,
              updatedAt: record.createdAt || record.loader?.updatedAt,
            },
            "loaders/" + loaderId + "/meta.json"
          );
        }
      }
      if (loader) {
        return loader.projectId ? loader : pseudoLoaderFromLegacy(loader);
      }
    }
  }
  const database = await loadDatabase();
  return (
    database.loaders.find((loader) => loader.proId === loaderId) ||
    database.loaders.find((loader) => loader.id === loaderId) ||
    null
  );
}

export async function getLoaderByProId(proId) {
  const loader = await getLoader(proId);
  return loader && loader.proId === proId ? loader : null;
}

export async function getLoaderByMainId(mainId) {
  const database = await loadDatabase();
  return database.loaders.find((loader) => loader.mainId === mainId) || null;
}

export async function getLoaderSource(loader) {
  assertStorage();
  return readStoredSource(loader);
}

export async function consumeUnlockUse(useKey) {
  assertStorage();
  try {
    await put(
      "used-tokens/" + useKey + ".json",
      JSON.stringify({ usedAt: new Date().toISOString() }),
      {
        access: blobAccess(),
        allowOverwrite: false,
        contentType: "application/json; charset=utf-8",
      }
    );
    return true;
  } catch (error) {
    const message = String(error?.message || error);
    if (/already exists|allowOverwrite|precondition/i.test(message)) return false;
    throw error;
  }
}
