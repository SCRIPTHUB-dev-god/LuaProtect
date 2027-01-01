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
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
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

let versionCounter = 0;
function newVersionId() {
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
  versionCounter += 1;
  return (
    stamp +
    "-" +
    String(versionCounter).padStart(6, "0") +
    "-" +
    inviteId(10)
  );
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
    editSource:
      typeof meta.editSource === "string" && meta.editSource.trim()
        ? meta.editSource
        : null,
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
    const uploadedAt = blob.uploadedAt
      ? new Date(blob.uploadedAt).getTime()
      : 0;
    const current = latest.get(id);
    if (
      !current ||
      uploadedAt > current.uploadedAt ||
      (uploadedAt === current.uploadedAt && version > current.version)
    ) {
      latest.set(id, { version, pathname: blob.pathname, uploadedAt });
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
  const version = newVersionId();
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
  const version = newVersionId();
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
  delete savedLoader.nestedFailed;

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
    verifyRecord.sourceHash !== hash ||
    (verifyRecord.loader?.editSource || null) !== (loader.editSource || null)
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


// main.lua disimpan apa adanya dan punya link raw sendiri dari mainId.
// Kalau isi main.lua loadstring, dia tetap loadstring. Reprotect cuma
// ganti mainId, jadi link raw lama mati. proId tidak diganti, jadi
// loadstring loader yang sudah disebar tetap sama.
function stripEnablePrintMarker(source) {
  const text = String(source || "");
  return text.startsWith(ENABLE_PRINT_OFF_MARKER)
    ? text.slice(ENABLE_PRINT_OFF_MARKER.length).replace(/^\r?\n/, "")
    : text;
}

function parseSingleLoadstringUrl(source) {
  let text = String(source || "").replace(/^\uFEFF/, "").trim();
  if (text.startsWith(ENABLE_PRINT_OFF_MARKER)) {
    text = text.slice(ENABLE_PRINT_OFF_MARKER.length).trim();
  }
  text = text.replace(/^(?:--[^\n]*(?:\n|$)\s*)+/, "").trim();
  const urlPattern =
    'loadstring\\s*\\(\\s*game\\s*:\\s*HttpGet(?:Async)?\\s*\\(\\s*(?:"([^"]+)"|\'([^\']+)\'|\\[\\[([\\s\\S]*?)\\]\\])\\s*(?:,[^)]*)?\\)\\s*\\)';
  let match = text.match(
    new RegExp(
      "^(?:return\\s+)?" +
        urlPattern +
        "\\s*(?:\\(\\s*(?:\\.\\.\\.)?\\s*\\))?\\s*;?\\s*(?:--[^\\n]*)?$"
    )
  );
  if (!match) {
    match = text.match(
      new RegExp(
        "^local\\s+([A-Za-z_]\\w*)\\s*=\\s*" +
          urlPattern +
          "\\s*;?\\s*(?:return\\s+)?\\1\\s*\\(\\s*(?:\\.\\.\\.)?\\s*\\)\\s*;?\\s*(?:--[^\\n]*)?$"
      )
    );
    if (match) match = [match[0], match[2], match[3], match[4]];
  }
  if (!match) return null;
  return String(match[1] || match[2] || match[3] || "").trim() || null;
}

function ownLoadstringId(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.hostname !== "luau-pro.vercel.app") return null;
  const fileMatch = url.pathname.match(/^\/files\/v1\/([^/]+)\.lua$/);
  if (fileMatch) return decodeURIComponent(fileMatch[1]);
  if (url.pathname === "/api/file") {
    const file = url.searchParams.get("file") || "";
    return file.endsWith(".lua") ? file.slice(0, -4) : null;
  }
  return null;
}

function isPrivateIp(ip) {
  const value = String(ip || "").toLowerCase();
  if (value.startsWith("::ffff:")) return isPrivateIp(value.slice(7));
  if (isIP(value) === 4) {
    const parts = value.split(".").map(Number);
    return (
      parts[0] === 0 ||
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) ||
      parts[0] >= 224
    );
  }
  return (
    value === "::1" ||
    value.startsWith("fe80:") ||
    value.startsWith("fc") ||
    value.startsWith("fd")
  );
}

async function assertPublicHttpsUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw fail(400, "Loadstring URL is not valid.");
  }
  if (url.protocol !== "https:") {
    throw fail(400, "Reprotect only accepts an https loadstring URL.");
  }
  const hostname = url.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    (isIP(hostname) && isPrivateIp(hostname))
  ) {
    throw fail(400, "Reprotect cannot fetch a local loadstring URL.");
  }
  if (!isIP(hostname)) {
    let addresses;
    try {
      addresses = await lookup(hostname, { all: true });
    } catch {
      throw fail(502, "Loadstring target host could not be found.");
    }
    if (!addresses.length || addresses.some((item) => isPrivateIp(item.address))) {
      throw fail(400, "Reprotect cannot fetch a local loadstring URL.");
    }
  }
  return url;
}

async function fetchExternalLoadstringSource(rawUrl, options = {}) {
  const url = await assertPublicHttpsUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/plain, */*",
        "User-Agent": "luau-pro-reprotect",
      },
    });
  } catch {
    throw fail(502, "Loadstring target could not be fetched.");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    throw fail(
      response.status === 404 ? 404 : 502,
      "Loadstring target HTTP " +
        response.status +
        ". The target is gone or wrong, edit the loader and paste the real main.lua."
    );
  }
  await assertPublicHttpsUrl(response.url || rawUrl);
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > 5 * 1024 * 1024) {
    throw fail(413, "Loadstring target is too large to reprotect.");
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > 5 * 1024 * 1024) {
    throw fail(413, "Loadstring target is too large to reprotect.");
  }
  if (
    !options.allowHtml &&
    /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(text)
  ) {
    throw fail(400, "Loadstring target returned HTML, not Lua.");
  }
  if (!text.trim()) throw fail(404, "Loadstring target is empty.");
  return text;
}

async function resolveLoadstringUrl(
  url,
  database,
  currentLoader,
  depth = 0,
  seen = new Set()
) {
  if (depth >= 5 || seen.has(url)) {
    throw fail(400, "Loadstring target loops back to itself.");
  }
  const nextSeen = new Set(seen);
  nextSeen.add(url);

  const ownId = ownLoadstringId(url);
  if (ownId) {
    if (
      ownId === currentLoader?.proId ||
      ownId === currentLoader?.id ||
      ownId === currentLoader?.mainId ||
      ownId === currentLoader?.projectId
    ) {
      throw fail(
        400,
        "main.lua cannot be a loadstring to its own loader or project. Paste the real main.lua."
      );
    }
    const targetLoader =
      database.loaders.find(
        (loader) =>
          loader.proId === ownId || loader.id === ownId || loader.mainId === ownId
      ) || null;
    if (targetLoader) {
      const targetSource = await readStoredSource(targetLoader, database);
      if (typeof targetSource !== "string" || targetSource === "") {
        throw fail(404, "Loadstring target main.lua was not found.");
      }
      const resolved = await resolveLoadstringSource(
        targetSource,
        database,
        currentLoader,
        { depth: depth + 1, seen: nextSeen }
      );
      return resolved.source;
    }
    const targetProject =
      database.projects.find((project) => project.id === ownId) || null;
    if (targetProject) {
      const targetLoaders = Array.isArray(targetProject.loaders)
        ? targetProject.loaders
        : database.loaders.filter((loader) => loader.projectId === ownId);
      if (targetLoaders.length !== 1) {
        throw fail(
          400,
          "Loadstring target project has " +
            targetLoaders.length +
            " loaders. Paste the real main.lua or use one loader loadstring."
        );
      }
      const targetSource = await readStoredSource(targetLoaders[0], database);
      if (typeof targetSource !== "string" || targetSource === "") {
        throw fail(404, "Loadstring target main.lua was not found.");
      }
      const resolved = await resolveLoadstringSource(
        targetSource,
        database,
        currentLoader,
        { depth: depth + 1, seen: nextSeen }
      );
      return resolved.source;
    }
    throw fail(
      404,
      "Loadstring target was not found. Its Custom ID may have changed or it was deleted. Edit the loader and paste the real main.lua."
    );
  }

  const externalSource = await fetchExternalLoadstringSource(url);
  const resolved = await resolveLoadstringSource(
    externalSource,
    database,
    currentLoader,
    { depth: depth + 1, seen: nextSeen }
  );
  return resolved.source;
}

async function resolveLoadstringSource(
  source,
  database,
  currentLoader,
  options = {}
) {
  const url = parseSingleLoadstringUrl(source);
  if (!url) return { source: String(source), changed: false };
  const resolvedSource = await resolveLoadstringUrl(
    url,
    database,
    currentLoader,
    Number(options.depth || 0),
    options.seen || new Set()
  );
  return { source: resolvedSource, changed: true };
}


// Script asli hasil expand sering masih punya loadstring lain di dalam,
// contoh library UI atau module tambahan. Itu yang bikin ready lets run
// lalu HTTP 404 di line tengah main. Nested loadstring itu ikut di-expand
// buat runtime, Edit tetap nampilin code awal dari editSource.
function stringAssignments(source) {
  const assignments = [];
  const pattern =
    /(?:^|[;\n])\s*(?:local\s+)?([A-Za-z_]\w*)\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
  let match;
  while ((match = pattern.exec(source))) {
    const value = match[2] || match[3] || "";
    if (/^https?:\/\//i.test(value)) {
      assignments.push({ name: match[1], value, index: match.index });
    }
  }
  return assignments;
}

function assignedUrl(assignments, name, index) {
  let value = null;
  for (const assignment of assignments) {
    if (assignment.name === name && assignment.index < index) {
      value = assignment.value;
    }
  }
  return value;
}

function skipLongBracket(source, index) {
  const open = source.slice(index).match(/^\[(=*)\[/);
  if (!open) return null;
  const close = "]" + open[1] + "]";
  const closeIndex = source.indexOf(close, index + open[0].length);
  return closeIndex < 0 ? source.length : closeIndex + close.length;
}

function findMatchingParen(source, openIndex) {
  let depth = 0;
  let index = openIndex;
  while (index < source.length) {
    if (source.startsWith("--", index)) {
      const blockEnd = skipLongBracket(source, index + 2);
      if (blockEnd !== null) {
        index = blockEnd;
      } else {
        const lineEnd = source.indexOf("\n", index + 2);
        index = lineEnd < 0 ? source.length : lineEnd + 1;
      }
      continue;
    }
    const char = source[index];
    if (char === '"' || char === "'") {
      index += 1;
      while (index < source.length) {
        if (source[index] === "\\") index += 2;
        else if (source[index] === char || source[index] === "\n") {
          index += 1;
          break;
        } else index += 1;
      }
      continue;
    }
    if (char === "[") {
      const longEnd = skipLongBracket(source, index);
      if (longEnd !== null) {
        index = longEnd;
        continue;
      }
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

function findNestedHttpGetMatches(source) {
  const text = String(source || "");
  const assignments = stringAssignments(text);
  const loadstringPattern =
    /^(?:(?:getgenv\s*\(\s*\)|_G|shared)\s*\.\s*)?loadstring\s*\(\s*game\s*:\s*HttpGet(?:Async)?\s*\(\s*(?:"([^"]+)"|'([^']+)'|\[\[([\s\S]*?)\]\]|([A-Za-z_]\w*))\s*(?:,[^)]*)?\)\s*\)/;
  const directPattern =
    /^game\s*:\s*HttpGet(?:Async)?\s*\(\s*(?:"([^"]+)"|'([^']+)'|\[\[([\s\S]*?)\]\]|([A-Za-z_]\w*))\s*(?:,[^)]*)?\)/;
  const matches = [];
  let index = 0;
  while (index < text.length) {
    if (text.startsWith("--", index)) {
      const blockEnd = skipLongBracket(text, index + 2);
      if (blockEnd !== null) {
        index = blockEnd;
      } else {
        const lineEnd = text.indexOf("\n", index + 2);
        index = lineEnd < 0 ? text.length : lineEnd + 1;
      }
      continue;
    }
    const char = text[index];
    if (char === '"' || char === "'") {
      index += 1;
      while (index < text.length) {
        if (text[index] === "\\") index += 2;
        else if (text[index] === char || text[index] === "\n") {
          index += 1;
          break;
        } else index += 1;
      }
      continue;
    }
    if (char === "[") {
      const longEnd = skipLongBracket(text, index);
      if (longEnd !== null) {
        index = longEnd;
        continue;
      }
    }
    if (/[A-Za-z_]/.test(char)) {
      const previous = index > 0 ? text[index - 1] : "";
      const rest = text.slice(index);
      if (!/[A-Za-z0-9_]/.test(previous)) {
        const loadstringMatch = rest.match(loadstringPattern);
        if (loadstringMatch) {
          const url =
            loadstringMatch[1] ||
            loadstringMatch[2] ||
            loadstringMatch[3] ||
            (loadstringMatch[4]
              ? assignedUrl(assignments, loadstringMatch[4], index)
              : null);
          if (url) {
            matches.push({
              kind: "loadstring",
              start: index,
              end: index + loadstringMatch[0].length,
              url: String(url).trim(),
            });
            index += loadstringMatch[0].length;
            continue;
          }
        }
        const dynamicHead = rest.match(
          /^(?:(?:getgenv\s*\(\s*\)|_G|shared)\s*\.\s*)?loadstring\s*\(\s*game\s*:\s*HttpGet(?:Async)?\s*\(/
        );
        if (dynamicHead) {
          const httpOpen = index + dynamicHead[0].length - 1;
          const httpClose = findMatchingParen(text, httpOpen);
          if (httpClose > httpOpen) {
            const tail = text.slice(httpClose + 1).match(/^\s*\)/);
            if (tail) {
              const end = httpClose + 1 + tail[0].length;
              matches.push({
                kind: "loadstringDynamic",
                start: index,
                end,
                url: "",
                original: text.slice(index, end),
              });
              index = end;
              continue;
            }
          }
        }
        const directMatch = rest.match(directPattern);
        if (directMatch && previous !== "." && previous !== ":") {
          const url =
            directMatch[1] ||
            directMatch[2] ||
            directMatch[3] ||
            (directMatch[4]
              ? assignedUrl(assignments, directMatch[4], index)
              : null);
          if (url) {
            matches.push({
              kind: "direct",
              start: index,
              end: index + directMatch[0].length,
              url: String(url).trim(),
            });
            index += directMatch[0].length;
            continue;
          }
        }
      }
        const dynamicDirectHead = rest.match(
          /^game\s*:\s*HttpGet(?:Async)?\s*\(/
        );
        if (dynamicDirectHead && previous !== "." && previous !== ":") {
          const httpOpen = index + dynamicDirectHead[0].length - 1;
          const httpClose = findMatchingParen(text, httpOpen);
          if (httpClose > httpOpen) {
            const end = httpClose + 1;
            matches.push({
              kind: "directDynamic",
              start: index,
              end,
              url: "",
              original: text.slice(index, end),
            });
            index = end;
            continue;
          }
        }
      const word = rest.match(/^[A-Za-z_]\w*/);
      index += word ? word[0].length : 1;
      continue;
    }
    index += 1;
  }
  return matches;
}

function luaString(value) {
  return JSON.stringify(String(value));
}

function nestedLoadstringFallback(url) {
  return (
    "select(1, function(...) " +
    "local _luauProOk, _luauProResult = pcall(function(...) " +
    "return loadstring(game:HttpGet(" +
    luaString(url) +
    "))(...) end, ...); " +
    "if _luauProOk then return _luauProResult end; " +
    "warn(" +
    luaString("[luau-pro] nested loadstring failed: " + url) +
    "); return nil end)"
  );
}

function dynamicLoadstringFallback(original) {
  return (
    "select(1, function(...) " +
    "local _luauProOk, _luauProResult = pcall(function(...) " +
    "return " +
    original +
    "(...) end, ...); " +
    "if _luauProOk then return _luauProResult end; " +
    'warn("[luau-pro] nested loadstring failed"); return nil end)'
  );
}

function directHttpGetFallback(url) {
  return (
    "select(1, function() " +
    "local _luauProOk, _luauProResult = pcall(function() " +
    "return game:HttpGet(" +
    luaString(url) +
    ") end); " +
    "if _luauProOk then return _luauProResult end; " +
    "warn(" +
    luaString("[luau-pro] HttpGet failed: " + url) +
    '); return "" end)()'
  );
}

function dynamicDirectHttpGetFallback(original) {
  return (
    "select(1, function() " +
    "local _luauProOk, _luauProResult = pcall(function() " +
    "return " +
    original +
    " end); " +
    "if _luauProOk then return _luauProResult end; " +
    'warn("[luau-pro] HttpGet failed"); return "" end)()'
  );
}

function luaLongString(value) {
  const text = String(value);
  let level = 0;
  while (text.includes("]" + "=".repeat(level) + "]")) level += 1;
  const equals = "=".repeat(level);
  return (
    "[" +
    equals +
    "[" +
    (text.startsWith("\n") ? "\n" : "") +
    text +
    "]" +
    equals +
    "]"
  );
}

async function inlineNestedLoadstrings(
  source,
  database,
  currentLoader,
  options = {}
) {
  const depth = Number(options.depth || 0);
  const seen = options.seen || new Set();
  const matches = findNestedHttpGetMatches(source);
  if (!matches.length) {
    return { source: String(source), changed: false, failed: [] };
  }
  let result = String(source);
  let changed = false;
  const failed = [];
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const match = matches[i];
    let replacement = null;
    if (match.kind === "loadstringDynamic") {
      replacement = dynamicLoadstringFallback(match.original);
    } else if (match.kind === "directDynamic") {
      replacement = dynamicDirectHttpGetFallback(match.original);
    } else if (match.kind === "loadstring") {
      if (seen.has(match.url) || depth >= 5) {
        replacement = nestedLoadstringFallback(match.url);
        failed.push({
          url: match.url,
          message: "Nested loadstring loops back to itself.",
          statusCode: 400,
        });
      } else {
        try {
          const targetSource = await resolveLoadstringUrl(
            match.url,
            database,
            currentLoader,
            depth + 1,
            seen
          );
          const nested = await inlineNestedLoadstrings(
            stripEnablePrintMarker(targetSource),
            database,
            currentLoader,
            {
              depth: depth + 1,
              seen: new Set([...seen, match.url]),
            }
          );
          failed.push(...nested.failed);
          replacement =
            "select(1, function(...)\n" + nested.source + "\nend)";
        } catch (error) {
          replacement = nestedLoadstringFallback(match.url);
          failed.push({
            url: match.url,
            message: String(error?.message || "Nested loadstring failed."),
            statusCode: Number(error?.statusCode || 500),
          });
        }
      }
    } else if (ownLoadstringId(match.url)) {
      try {
        const targetSource = await resolveLoadstringUrl(
          match.url,
          database,
          currentLoader,
          depth + 1,
          seen
        );
        replacement = luaLongString(stripEnablePrintMarker(targetSource));
      } catch (error) {
        replacement = directHttpGetFallback(match.url);
        failed.push({
          url: match.url,
          message: String(error?.message || "HttpGet target failed."),
          statusCode: Number(error?.statusCode || 500),
        });
      }
    } else {
      try {
        await fetchExternalLoadstringSource(match.url, { allowHtml: true });
      } catch (error) {
        if (Number(error?.statusCode || 0) === 404) {
          replacement = directHttpGetFallback(match.url);
          failed.push({
            url: match.url,
            message: String(error?.message || "HttpGet target HTTP 404."),
            statusCode: 404,
          });
        }
      }
    }
    if (replacement !== null) {
      result =
        result.slice(0, match.start) + replacement + result.slice(match.end);
      changed = true;
    }
  }
  return { source: result, changed, failed };
}

// Loader yang sudah di-reprotect sebelum editSource ada masih bisa dibalikin
// tampilan Edit-nya dari versi sebelumnya, asal versi itu memang bekas
// Reprotect: source sebelumnya loadstring, source sekarang script asli,
// dan mainId berubah. Edit manual biasa mainId-nya tetap, jadi ga ikut.
async function recoverEditSource(loader) {
  if (typeof loader?.editSource === "string" && loader.editSource.trim()) {
    return stripEnablePrintMarker(loader.editSource);
  }
  const proId = loader?.proId || loader?.id;
  if (!proId) return null;
  const blobs = await listAll("database/loaders/" + proId + "/versions/");
  const versions = blobs
    .filter((blob) => blob.pathname.endsWith(".json"))
    .map((blob) => ({
      pathname: blob.pathname,
      version: blob.pathname.split("/").pop().slice(0, -5),
      uploadedAt: blob.uploadedAt
        ? new Date(blob.uploadedAt).getTime()
        : 0,
    }))
    .sort(
      (a, b) =>
        b.uploadedAt - a.uploadedAt || b.version.localeCompare(a.version)
    );
  if (versions.length < 2) return null;
  let currentIndex = versions.findIndex(
    (item) => item.version === loader.sourceVersion
  );
  if (currentIndex < 0) currentIndex = 0;
  const previous = versions[currentIndex + 1];
  if (!previous) return null;
  const [currentRecord, previousRecord] = await Promise.all([
    readJsonPath(versions[currentIndex].pathname),
    readJsonPath(previous.pathname),
  ]);
  if (!currentRecord || !previousRecord) return null;
  if (!parseSingleLoadstringUrl(previousRecord.source)) return null;
  if (parseSingleLoadstringUrl(currentRecord.source)) return null;
  const currentLoader = currentRecord.loader || {};
  const previousLoader = previousRecord.loader || {};
  if (
    !currentLoader.mainId ||
    !previousLoader.mainId ||
    currentLoader.mainId === previousLoader.mainId ||
    currentLoader.name !== previousLoader.name ||
    currentLoader.projectId !== previousLoader.projectId ||
    Boolean(currentLoader.supportAll) !== Boolean(previousLoader.supportAll) ||
    JSON.stringify(currentLoader.placeIds || []) !==
      JSON.stringify(previousLoader.placeIds || []) ||
    (currentLoader.enablePrint !== false) !==
      (previousLoader.enablePrint !== false)
  ) {
    return null;
  }
  return stripEnablePrintMarker(previousRecord.source);
}

export async function getLoaderEditSource(loader) {
  assertStorage();
  return recoverEditSource(loader);
}

// main.lua tidak di-expand lagi. Code yang disimpan persis code di Edit,
// termasuk kalau isinya cuma loadstring atau ada nested loadstring.
async function prepareLoaderSource(inputSource) {
  return {
    source: String(inputSource),
    editSource: null,
    changed: false,
    failed: [],
  };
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
  let source = String(input.source ?? input.main ?? input.mainLua ?? "");
  if (!name) throw fail(400, "Loader name is required.");
  if (!source.trim()) throw fail(400, "main.lua is required.");
  const preparedSource = await prepareLoaderSource(source, database, {
    projectId: project.id,
  });
  source = preparedSource.source;
  const editSource = preparedSource.editSource;

  const support = normalizeLoaderSupport(input, null, project);
  const ids = usedIds(database);
  let proId = inviteId(20);
  while (ids.has(proId)) proId = inviteId(20);
  let mainId = inviteId(20);
  while (mainId === proId || ids.has(mainId)) mainId = inviteId(20);

  const now = new Date().toISOString();
  const savedLoader = await writeLoaderVersion(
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
      editSource,
      enablePrint:
        input.enablePrint === undefined
          ? !source.startsWith(ENABLE_PRINT_OFF_MARKER)
          : Boolean(input.enablePrint),
      createdAt: now,
      updatedAt: now,
    },
    source
  );
  return { ...savedLoader, nestedFailed: preparedSource.failed || [] };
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
  let source = hasNewSource
    ? inputSource
    : await readStoredSource(loader, database);
  let editSource = loader.editSource || null;
  let nestedFailed = [];
  if (hasNewSource) {
    const preparedSource = await prepareLoaderSource(
      source,
      database,
      loader
    );
    source = preparedSource.source;
    editSource = preparedSource.editSource;
    nestedFailed = preparedSource.failed || [];
  }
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
      editSource,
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
    return {
      ...pseudoLoaderFromLegacy({ ...savedLoader, projectId: null }),
      nestedFailed,
    };
  }
  return { ...savedLoader, nestedFailed };
}


export async function reprotectLoader(id) {
  const database = await loadDatabase();
  const loader =
    database.loaders.find((item) => item.proId === id) ||
    database.loaders.find((item) => item.id === id) ||
    null;
  if (!loader) throw fail(404, "Loader not found.");
  if (!loader.proId || !loader.mainId) {
    throw fail(400, "This loader uses an old format. Publish it again first.");
  }

  let project =
    database.projects.find((item) => item.id === loader.projectId) || null;
  if (!project && loader.legacy) project = projectFromLegacy(loader);
  if (!project) throw fail(404, "Project not found.");

  const storedSource = await readStoredSource(loader, database);
  if (typeof storedSource !== "string" || storedSource === "") {
    throw fail(404, "main.lua not found.");
  }
  const savedEditSource = await recoverEditSource(loader);
  const rawSource =
    savedEditSource || stripEnablePrintMarker(storedSource);
  const sourceChanged =
    rawSource !== stripEnablePrintMarker(storedSource);
  const nestedFailed = [];
  const resolved = { source: rawSource, changed: sourceChanged };

  const ids = usedIds(database, null, loader.proId);
  let mainId = inviteId(20);
  while (mainId === loader.proId || ids.has(mainId)) mainId = inviteId(20);

  const keepLegacy = Boolean(loader.legacy);
  const savedLoader = await writeLoaderVersion(
    {
      ...loader,
      id: loader.proId,
      proId: loader.proId,
      mainId,
      projectId: keepLegacy ? null : project.id,
      type: keepLegacy ? project.type : loader.type,
      fallbackType: project.fallbackType,
      fallbackText: project.fallbackText,
      editSource: null,
      enablePrint:
        loader.enablePrint !== false &&
        !storedSource.startsWith(ENABLE_PRINT_OFF_MARKER),
    },
    resolved.source
  );
  const result = keepLegacy
    ? pseudoLoaderFromLegacy({ ...savedLoader, projectId: null })
    : savedLoader;
  return {
    ...result,
    reprotected: true,
    sourceChanged: resolved.changed,
    nestedFailed,
    previousMainId: loader.mainId,
  };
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

// Isi link raw main.lua. Loader lama yang runtime-nya sempat di-expand
// dibalikin ke code awal dari editSource, jadi loadstring tetap loadstring.
export async function getLoaderRawSource(loader) {
  assertStorage();
  const editSource = await recoverEditSource(loader);
  if (editSource) return editSource;
  const storedSource = await readStoredSource(loader);
  return typeof storedSource === "string"
    ? stripEnablePrintMarker(storedSource)
    : storedSource;
}

