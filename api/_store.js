// Storage for projects and loaders in Vercel Blob.
// projects/{projectId}/meta.json
// loaders/{loaderId}/meta.json + main-{mainId}.lua
// Old records without projectId are read as a project with one loader,
// then split into the new structure on the first change.
import { del, get, list, put } from "@vercel/blob";
import { inviteId } from "./_shared.js";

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

function makeError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function streamToText(stream) {
  if (typeof stream === "string") return stream;

  if (typeof stream.getReader === "function") {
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

async function writeText(pathname, text, allowOverwrite = true) {
  await put(pathname, text, {
    access: blobAccess(),
    allowOverwrite,
    contentType: "text/plain; charset=utf-8",
  });
}

async function writeJson(pathname, data, allowOverwrite = true) {
  await put(pathname, JSON.stringify(data, null, 2), {
    access: blobAccess(),
    allowOverwrite,
    contentType: "application/json; charset=utf-8",
  });
}

async function deleteFolder(prefix) {
  const blobs = await listAll(prefix);
  const pathnames = blobs.map((blob) => blob.pathname);
  if (pathnames.length) await del(pathnames);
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
  };
}

function normalizeLoaderMeta(meta, pathname) {
  const folderId = pathname.split("/")[1] || meta.id;
  return {
    ...meta,
    id: meta.proId || meta.id || folderId,
    proId: meta.proId || null,
    mainId: meta.mainId || null,
    projectId: meta.projectId || null,
    name: meta.name || "Untitled loader",
    type: meta.type || "universal",
    placeIds: Array.isArray(meta.placeIds) ? meta.placeIds.map(String) : [],
    fallbackType: meta.fallbackType || "kick",
    fallbackText: meta.fallbackText || "",
    supportAll: Boolean(meta.supportAll),
    sourcePath: meta.sourcePath || "loaders/" + folderId + "/main.lua",
  };
}

const PROJECT_TYPES = ["universal", "one", "multi"];
const FALLBACK_TYPES = ["kick", "notif", "print", "warn"];

export function normalizeProjectSettings(input = {}, existing = {}) {
  let type = input.type ?? existing.type ?? "universal";
  if (!PROJECT_TYPES.includes(type)) {
    throw makeError("Project type is not valid.");
  }

  let rawPlaceIds = input.placeIds ?? existing.placeIds ?? [];
  if (input.placeId !== undefined) rawPlaceIds = [input.placeId];
  if (!Array.isArray(rawPlaceIds)) rawPlaceIds = [rawPlaceIds];

  const placeIds = [...new Set(
    rawPlaceIds.map((value) => String(value ?? "").trim()).filter(Boolean)
  )];
  for (const placeId of placeIds) {
    if (!/^\d+$/.test(placeId)) {
      throw makeError("Place ID can only use numbers.");
    }
  }

  if (type === "multi" && placeIds.length === 0) type = "universal";
  if (type === "universal") placeIds.length = 0;
  if (type === "one" && placeIds.length !== 1) {
    throw makeError("Place ID is required for One Game.");
  }

  const fallbackType = input.fallbackType ?? existing.fallbackType ?? "kick";
  if (!FALLBACK_TYPES.includes(fallbackType)) {
    throw makeError("Fallback type is not valid.");
  }
  const fallbackText = String(
    input.fallbackText ?? existing.fallbackText ?? ""
  ).trim().slice(0, 500) || "This game is not supported.";
  const keylessValue = input.keyless ?? existing.keyless ?? true;
  const keyless = keylessValue === true || keylessValue === "true";

  return { type, placeIds, fallbackType, fallbackText, keyless };
}

export function normalizeLoaderSupport(project, input = {}, existing = {}, options = {}) {
  const validate = options.validate !== false;
  if (project.type === "universal") {
    return { supportAll: true, placeIds: [] };
  }

  const projectPlaceIds = (project.placeIds || []).map(String);
  let rawPlaceIds = input.placeIds ?? existing.placeIds ?? [];
  if (!Array.isArray(rawPlaceIds)) rawPlaceIds = [rawPlaceIds];
  let placeIds = [...new Set(
    rawPlaceIds.map((value) => String(value ?? "").trim()).filter(Boolean)
  )];

  for (const placeId of placeIds) {
    if (!/^\d+$/.test(placeId)) {
      throw makeError("Place ID can only use numbers.");
    }
    if (validate && input.placeIds !== undefined && !projectPlaceIds.includes(placeId)) {
      throw makeError("Game support can only use games from this project.");
    }
  }
  placeIds = placeIds.filter((placeId) => projectPlaceIds.includes(placeId));

  const supportAllValue = input.supportAll ?? existing.supportAll ?? false;
  let supportAll = supportAllValue === true || supportAllValue === "true";
  if (supportAll) placeIds = [...projectPlaceIds];
  if (placeIds.length === projectPlaceIds.length && projectPlaceIds.length > 0) {
    supportAll = true;
  }
  if (placeIds.length === 0 && validate) {
    throw makeError("Select at least one supported game.");
  }

  return { supportAll, placeIds };
}

async function listProjectRecords() {
  assertStorage();
  const blobs = await listAll("projects/");
  const metaBlobs = blobs.filter((blob) => blob.pathname.endsWith("/meta.json"));
  const projects = [];
  for (const blob of metaBlobs) {
    const text = await readText(blob.pathname);
    if (!text) continue;
    try {
      projects.push(normalizeProjectMeta(JSON.parse(text), blob.pathname));
    } catch {
      // Skip a broken meta file instead of breaking the whole list.
    }
  }
  return projects;
}

async function listLoaderRecords() {
  assertStorage();
  const blobs = await listAll("loaders/");
  const metaBlobs = blobs.filter((blob) => blob.pathname.endsWith("/meta.json"));
  const loaders = [];
  for (const blob of metaBlobs) {
    const text = await readText(blob.pathname);
    if (!text) continue;
    try {
      loaders.push(normalizeLoaderMeta(JSON.parse(text), blob.pathname));
    } catch {
      // Skip a broken meta file instead of breaking the whole list.
    }
  }
  return loaders;
}

function projectFromLegacy(loader) {
  return {
    version: 5,
    id: loader.proId || loader.id,
    name: loader.name,
    type: loader.type || "universal",
    placeIds: Array.isArray(loader.placeIds) ? loader.placeIds : [],
    fallbackType: loader.fallbackType || "kick",
    fallbackText: loader.fallbackText || "",
    keyless: true,
    createdAt: loader.createdAt,
    legacy: true,
  };
}

function pseudoLoaderFromLegacy(loader) {
  return {
    ...loader,
    projectId: loader.proId || loader.id,
    supportAll: true,
    placeIds: Array.isArray(loader.placeIds) ? loader.placeIds : [],
    legacy: true,
  };
}

function attachLoaders(project, loaderRecords) {
  const loaders = loaderRecords
    .filter((loader) => loader.projectId === project.id)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  if (project.legacy) {
    const legacy = loaderRecords.find(
      (loader) => !loader.projectId && (loader.proId || loader.id) === project.id
    );
    if (legacy) loaders.push(pseudoLoaderFromLegacy(legacy));
  }

  return { ...project, loaders };
}

export async function listProjects() {
  const [projectRecords, loaderRecords] = await Promise.all([
    listProjectRecords(),
    listLoaderRecords(),
  ]);
  const rawIds = new Set(projectRecords.map((project) => project.id));
  const legacyProjects = loaderRecords
    .filter((loader) => !loader.projectId && loader.proId && !rawIds.has(loader.proId))
    .map(projectFromLegacy);

  return [...projectRecords, ...legacyProjects]
    .map((project) => attachLoaders(project, loaderRecords))
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

export async function listLoaders() {
  const loaders = await listLoaderRecords();
  return loaders.sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

async function collectUsedIds() {
  const [projects, loaders] = await Promise.all([
    listProjectRecords(),
    listLoaderRecords(),
  ]);
  const usedIds = new Set();
  for (const project of projects) usedIds.add(project.id);
  for (const loader of loaders) {
    if (loader.id) usedIds.add(loader.id);
    if (loader.proId) usedIds.add(loader.proId);
    if (loader.mainId) usedIds.add(loader.mainId);
  }
  return usedIds;
}

function allocateId(usedIds) {
  let id = inviteId(20);
  while (usedIds.has(id)) id = inviteId(20);
  usedIds.add(id);
  return id;
}

function validateCustomId(customId, usedIds, currentId) {
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(customId)) {
    throw makeError("Custom ID can only use 3-32 letters, numbers, - and _.");
  }
  if (customId !== currentId && usedIds.has(customId)) {
    throw makeError("Custom ID is already used.", 409);
  }
}

// Split an old project+loader record into one project and one loader.
// The old id stays as the project id, so the old loadstring keeps working
// as the project loadstring.
async function splitLegacyProject(legacy) {
  const source = await readText(legacy.sourcePath);
  if (source === null) throw makeError("main.lua not found.", 404);

  const projectRecords = await listProjectRecords();
  let project = projectRecords.find((item) => item.id === legacy.proId) || null;
  if (!project) {
    const { legacy: _legacy, ...projectData } = projectFromLegacy(legacy);
    project = { ...projectData, version: 6 };
  }

  const usedIds = await collectUsedIds();
  const proId = allocateId(usedIds);
  const mainId = allocateId(usedIds);
  const sourcePath = "loaders/" + proId + "/main-" + mainId + ".lua";
  const loader = {
    version: 6,
    id: proId,
    proId,
    mainId,
    projectId: project.id,
    name: legacy.name,
    supportAll: true,
    placeIds: project.type === "universal" ? [] : [...(project.placeIds || [])],
    sourcePath,
    createdAt: legacy.createdAt || new Date().toISOString(),
  };

  await writeText(sourcePath, source, false);
  await writeJson("loaders/" + proId + "/meta.json", loader, false);
  await writeJson("projects/" + project.id + "/meta.json", project, true);
  await deleteFolder("loaders/" + legacy.proId + "/");

  return { project, loader };
}

async function ensureProjectRecord(id) {
  const projectRecords = await listProjectRecords();
  const project = projectRecords.find((item) => item.id === id);
  if (project) return { project, migratedLoader: null };

  const loaderRecords = await listLoaderRecords();
  const legacy = loaderRecords.find(
    (loader) => !loader.projectId && loader.proId === id
  );
  if (!legacy) throw makeError("Project not found.", 404);

  const split = await splitLegacyProject(legacy);
  return { project: split.project, migratedLoader: split.loader };
}

export async function getProjectById(id) {
  const projects = await listProjects();
  return projects.find((project) => project.id === id) || null;
}

export async function createProject(input = {}) {
  const name = String(input.name || "").trim();
  if (!name) throw makeError("Project name is required.");

  const settings = normalizeProjectSettings(input);
  const usedIds = await collectUsedIds();
  const id = allocateId(usedIds);
  const project = {
    version: 6,
    id,
    name,
    ...settings,
    createdAt: new Date().toISOString(),
  };

  await writeJson("projects/" + id + "/meta.json", project, false);
  return { ...project, loaders: [] };
}

export async function updateProject(id, input = {}) {
  const { project } = await ensureProjectRecord(id);

  const name = input.name === undefined ? project.name : String(input.name).trim();
  if (!name) throw makeError("Project name is required.");

  const settings = normalizeProjectSettings(input, project);
  const customId =
    input.customId === undefined ? "" : String(input.customId).trim();
  const nextId = customId || id;

  if (customId) {
    const usedIds = await collectUsedIds();
    validateCustomId(customId, usedIds, id);
  }

  const { loaders: _loaders, legacy: _legacy, ...projectMeta } = project;
  const nextProject = {
    ...projectMeta,
    version: 6,
    id: nextId,
    name,
    ...settings,
  };

  if (nextId !== id) {
    await writeJson("projects/" + nextId + "/meta.json", nextProject, false);

    const loaderRecords = await listLoaderRecords();
    for (const loader of loaderRecords) {
      if (loader.projectId !== id) continue;
      const { legacy: _loaderLegacy, ...loaderMeta } = loader;
      await writeJson("loaders/" + loader.proId + "/meta.json", {
        ...loaderMeta,
        projectId: nextId,
      });
    }

    await deleteFolder("projects/" + id + "/");
  } else {
    await writeJson("projects/" + id + "/meta.json", nextProject);
  }

  // Keep loader game support inside the new project games.
  const loaderRecords = await listLoaderRecords();
  for (const loader of loaderRecords) {
    if (loader.projectId !== nextId) continue;
    const support = normalizeLoaderSupport(nextProject, {}, loader, {
      validate: false,
    });
    if (
      support.supportAll !== loader.supportAll ||
      support.placeIds.join(",") !== (loader.placeIds || []).join(",")
    ) {
      const { legacy: _loaderLegacy, ...loaderMeta } = loader;
      await writeJson("loaders/" + loader.proId + "/meta.json", {
        ...loaderMeta,
        ...support,
      });
    }
  }

  return getProjectById(nextId);
}

export async function deleteProject(id) {
  const [projectRecords, loaderRecords] = await Promise.all([
    listProjectRecords(),
    listLoaderRecords(),
  ]);
  const project = projectRecords.find((item) => item.id === id);
  const legacy = loaderRecords.find(
    (loader) => !loader.projectId && loader.proId === id
  );
  const childLoaders = loaderRecords.filter(
    (loader) => loader.projectId === id
  );

  if (!project && !legacy && childLoaders.length === 0) {
    throw makeError("Project not found.", 404);
  }

  for (const loader of childLoaders) {
    await deleteFolder("loaders/" + loader.proId + "/");
  }
  if (legacy) await deleteFolder("loaders/" + legacy.proId + "/");
  if (project) await deleteFolder("projects/" + id + "/");

  return true;
}

export async function createLoader(input = {}) {
  const projectId = String(input.projectId || "").trim();
  if (!projectId) throw makeError("Project is required.");

  const { project } = await ensureProjectRecord(projectId);
  const name = String(input.name || "").trim();
  const source = String(input.source || "");
  if (!name) throw makeError("Loader name is required.");
  if (!source.trim()) throw makeError("main.lua is required.");

  const support = normalizeLoaderSupport(project, input);
  const usedIds = await collectUsedIds();
  const proId = allocateId(usedIds);
  const mainId = allocateId(usedIds);
  const sourcePath = "loaders/" + proId + "/main-" + mainId + ".lua";
  const loader = {
    version: 6,
    id: proId,
    proId,
    mainId,
    projectId: project.id,
    name,
    ...support,
    sourcePath,
    createdAt: new Date().toISOString(),
  };

  await writeText(sourcePath, source, false);
  await writeJson("loaders/" + proId + "/meta.json", loader, false);
  return loader;
}

export async function updateLoader(id, input = {}) {
  const loaderRecords = await listLoaderRecords();
  let loader = loaderRecords.find(
    (item) => item.proId === id || item.id === id
  );
  if (!loader) throw makeError("Loader not found.", 404);

  const wasLegacy = !loader.projectId;
  if (wasLegacy) {
    const split = await splitLegacyProject(loader);
    loader = split.loader;
  }

  const { project } = await ensureProjectRecord(loader.projectId);
  const name = input.name === undefined ? loader.name : String(input.name).trim();
  if (!name) throw makeError("Loader name is required.");

  const supportInputGiven =
    input.supportAll !== undefined || input.placeIds !== undefined;
  const support = normalizeLoaderSupport(project, input, loader, {
    validate: supportInputGiven,
  });

  const source =
    typeof input.source === "string" && input.source.trim()
      ? input.source
      : null;

  let customId =
    input.customId === undefined ? "" : String(input.customId).trim();
  // An old loader is shown with the project id. Saving that same id is
  // a no-op after the split, not a clash with the project.
  if (wasLegacy && customId === id) customId = "";
  const nextId = customId || loader.proId;

  if (customId) {
    const usedIds = await collectUsedIds();
    validateCustomId(customId, usedIds, loader.proId);
  }

  const { legacy: _legacy, ...loaderMeta } = loader;
  const nextSourcePath =
    "loaders/" + nextId + "/main-" + loader.mainId + ".lua";
  const nextLoader = {
    ...loaderMeta,
    version: 6,
    id: nextId,
    proId: nextId,
    projectId: project.id,
    name,
    ...support,
    sourcePath: nextSourcePath,
  };

  if (nextId !== loader.proId) {
    const nextSource = source ?? (await readText(loader.sourcePath));
    if (nextSource === null) throw makeError("main.lua not found.", 404);
    await writeText(nextSourcePath, nextSource, false);
    await writeJson("loaders/" + nextId + "/meta.json", nextLoader, false);
    await deleteFolder("loaders/" + loader.proId + "/");
  } else {
    if (source !== null) await writeText(loader.sourcePath, source);
    await writeJson("loaders/" + loader.proId + "/meta.json", nextLoader);
  }

  return nextLoader;
}

export async function deleteLoader(id) {
  const loaderRecords = await listLoaderRecords();
  const loader = loaderRecords.find(
    (item) => item.proId === id || item.id === id
  );
  if (!loader) throw makeError("Loader not found.", 404);

  if (!loader.projectId) {
    const split = await splitLegacyProject(loader);
    await deleteFolder("loaders/" + split.loader.proId + "/");
    return true;
  }

  await deleteFolder("loaders/" + loader.proId + "/");
  return true;
}

export async function getLoaderSource(loader) {
  return readText(loader.sourcePath);
}

export async function consumeUnlockUse(useKey) {
  assertStorage();
  try {
    await writeText("unlock-uses/" + useKey + ".txt", "used", false);
    return true;
  } catch {
    return false;
  }
}