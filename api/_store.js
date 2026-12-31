// Storage for published loaders in Vercel Blob.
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

function normalizeLoader(meta, pathname) {
  const folderId = pathname.split("/")[1] || meta.id;
  return {
    ...meta,
    id: meta.proId || meta.id || folderId,
    proId: meta.proId || null,
    mainId: meta.mainId || null,
    type: meta.type || "universal",
    placeIds: Array.isArray(meta.placeIds) ? meta.placeIds : [],
    fallbackType: meta.fallbackType || "kick",
    fallbackText: meta.fallbackText || "",
    sourcePath: meta.sourcePath || "loaders/" + folderId + "/main.lua",
  };
}

const PROJECT_TYPES = ["universal", "one", "multi"];
const FALLBACK_TYPES = ["kick", "notif", "print", "warn"];

export function normalizeProjectSettings(input = {}, existing = {}) {
  let type = input.type ?? existing.type ?? "universal";
  if (!PROJECT_TYPES.includes(type)) {
    const error = new Error("Project type is not valid.");
    error.statusCode = 400;
    throw error;
  }

  let rawPlaceIds = input.placeIds ?? existing.placeIds ?? [];
  if (input.placeId !== undefined) rawPlaceIds = [input.placeId];
  if (!Array.isArray(rawPlaceIds)) rawPlaceIds = [rawPlaceIds];

  const placeIds = [...new Set(
    rawPlaceIds.map((value) => String(value ?? "").trim()).filter(Boolean)
  )];
  for (const placeId of placeIds) {
    if (!/^\d+$/.test(placeId)) {
      const error = new Error("Place ID can only use numbers.");
      error.statusCode = 400;
      throw error;
    }
  }

  if (type === "multi" && placeIds.length === 0) type = "universal";
  if (type === "universal") placeIds.length = 0;
  if (type === "one" && placeIds.length !== 1) {
    const error = new Error("Place ID is required for One Game.");
    error.statusCode = 400;
    throw error;
  }

  const fallbackType = input.fallbackType ?? existing.fallbackType ?? "kick";
  if (!FALLBACK_TYPES.includes(fallbackType)) {
    const error = new Error("Fallback type is not valid.");
    error.statusCode = 400;
    throw error;
  }
  const fallbackText = String(
    input.fallbackText ?? existing.fallbackText ?? ""
  ).trim().slice(0, 500) || "This game is not supported.";

  return { type, placeIds, fallbackType, fallbackText };
}

export async function listLoaders() {
  assertStorage();

  const blobs = await listAll("loaders/");
  const metaBlobs = blobs.filter((blob) => blob.pathname.endsWith("/meta.json"));
  const loaders = [];

  for (const blob of metaBlobs) {
    const text = await readText(blob.pathname);
    if (!text) continue;
    try {
      loaders.push(normalizeLoader(JSON.parse(text), blob.pathname));
    } catch {
      // Skip a broken meta file instead of breaking the whole list.
    }
  }

  return loaders.sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

export async function createLoader({ name, source, type, placeId, placeIds, fallbackType, fallbackText }) {
  assertStorage();

  const cleanName = String(name || "").trim();
  const cleanSource = String(source || "");

  if (!cleanName) {
    const error = new Error("Project name is required.");
    error.statusCode = 400;
    throw error;
  }
  if (!cleanSource.trim()) {
    const error = new Error("main.lua is required.");
    error.statusCode = 400;
    throw error;
  }
  const settings = normalizeProjectSettings({ type, placeId, placeIds, fallbackType, fallbackText });

  const existing = await listLoaders();
  const usedIds = new Set(
    existing.flatMap((loader) => [loader.id, loader.proId, loader.mainId].filter(Boolean))
  );

  for (let attempt = 0; attempt < 20; attempt += 1) {
    let proId = inviteId(20);
    while (usedIds.has(proId)) proId = inviteId(20);

    let mainId = inviteId(20);
    while (mainId === proId || usedIds.has(mainId)) mainId = inviteId(20);

    const sourcePath = "loaders/" + proId + "/main-" + mainId + ".lua";
    const metaPath = "loaders/" + proId + "/meta.json";
    const loader = {
      version: 4,
      id: proId,
      proId,
      mainId,
      name: cleanName,
      proFile: "proA.lua",
      mainFile: "main.lua",
      sourcePath,
      ...settings,
      createdAt: new Date().toISOString(),
    };

    let sourceWritten = false;
    try {
      await put(sourcePath, cleanSource, {
        access: blobAccess(),
        allowOverwrite: false,
        contentType: "text/plain; charset=utf-8",
      });
      sourceWritten = true;

      await put(metaPath, JSON.stringify(loader, null, 2), {
        access: blobAccess(),
        allowOverwrite: false,
        contentType: "application/json; charset=utf-8",
      });

      return loader;
    } catch (error) {
      if (sourceWritten) {
        await del(sourcePath).catch(() => {});
      }

      const message = String(error?.message || error);
      if (/already exists|allowOverwrite|precondition/i.test(message)) {
        continue;
      }
      throw error;
    }
  }

  const error = new Error("Could not allocate a new invite id. Try Publish again.");
  error.statusCode = 409;
  throw error;
}

export async function deleteLoader(id) {
  assertStorage();

  const loaders = await listLoaders();
  const loader =
    loaders.find((item) => item.proId === id) ||
    loaders.find((item) => !item.proId && item.id === id) ||
    null;

  if (!loader) {
    const error = new Error("Project not found.");
    error.statusCode = 404;
    throw error;
  }

  const folderId = loader.proId || loader.id;
  const blobs = await listAll("loaders/" + folderId + "/");
  const pathnames = [
    ...new Set(
      [
        ...blobs.map((blob) => blob.pathname),
        loader.sourcePath,
        "loaders/" + folderId + "/meta.json",
      ].filter(Boolean)
    ),
  ];

  if (pathnames.length) await del(pathnames);
  return loader;
}

// Edit a project: change the name, main.lua source, project settings,
// or proId into a custom ID. The old source is never sent to the browser.
export async function updateLoader(id, { name, source, customId, type, placeId, placeIds, fallbackType, fallbackText } = {}) {
  assertStorage();

  const loaders = await listLoaders();
  const loader =
    loaders.find((item) => item.proId === id) ||
    loaders.find((item) => !item.proId && item.id === id) ||
    null;

  if (!loader) {
    const error = new Error("Project not found.");
    error.statusCode = 404;
    throw error;
  }
  if (!loader.proId || !loader.mainId) {
    const error = new Error("This project uses an old format. Publish it again first.");
    error.statusCode = 400;
    throw error;
  }

  const cleanName = name === undefined ? loader.name : String(name || "").trim();
  if (!cleanName) {
    const error = new Error("Project name is required.");
    error.statusCode = 400;
    throw error;
  }

  const nextProId =
    customId === undefined || customId === null || String(customId).trim() === ""
      ? loader.proId
      : String(customId).trim();
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(nextProId)) {
    const error = new Error("Custom ID can only use 3-32 letters, numbers, - and _.");
    error.statusCode = 400;
    throw error;
  }
  if (
    nextProId !== loader.proId &&
    (nextProId === loader.mainId ||
      loaders.some(
        (item) =>
          item !== loader &&
          [item.id, item.proId, item.mainId].filter(Boolean).includes(nextProId)
      ))
  ) {
    const error = new Error("Custom ID is already used.");
    error.statusCode = 409;
    throw error;
  }

  const settings = normalizeProjectSettings(
    { type, placeId, placeIds, fallbackType, fallbackText },
    loader
  );
  const hasNewSource = typeof source === "string" && source.trim() !== "";
  const sourceText = hasNewSource ? source : await readText(loader.sourcePath);
  if (sourceText === null) {
    const error = new Error("main.lua not found.");
    error.statusCode = 404;
    throw error;
  }

  const moving = nextProId !== loader.proId;
  const nextSourcePath = "loaders/" + nextProId + "/main-" + loader.mainId + ".lua";
  const nextMetaPath = "loaders/" + nextProId + "/meta.json";
  const { keys, ...loaderWithoutKeys } = loader;
  const updated = {
    ...loaderWithoutKeys,
    ...settings,
    version: 5,
    id: nextProId,
    proId: nextProId,
    name: cleanName,
    sourcePath: nextSourcePath,
    updatedAt: new Date().toISOString(),
  };

  try {
    await put(nextSourcePath, sourceText, {
      access: blobAccess(),
      allowOverwrite: !moving,
      contentType: "text/plain; charset=utf-8",
    });
  } catch (error) {
    const message = String(error?.message || error);
    if (moving && /already exists|allowOverwrite|precondition/i.test(message)) {
      const conflict = new Error("Custom ID is already used.");
      conflict.statusCode = 409;
      throw conflict;
    }
    throw error;
  }

  try {
    await put(nextMetaPath, JSON.stringify(updated, null, 2), {
      access: blobAccess(),
      allowOverwrite: !moving,
      contentType: "application/json; charset=utf-8",
    });
  } catch (error) {
    if (moving) await del(nextSourcePath).catch(() => {});
    throw error;
  }

  if (moving) {
    const oldBlobs = await listAll("loaders/" + loader.proId + "/");
    const oldPathnames = oldBlobs.map((blob) => blob.pathname);
    if (oldPathnames.length) await del(oldPathnames);
  }

  return updated;
}

// One-time mark for an unlock token. The first use writes the mark to
// storage, and a second use with the same mark is rejected.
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

export async function getLoaderByProId(proId) {
  const loaders = await listLoaders();
  return loaders.find((loader) => loader.proId === proId) || null;
}

export async function getLoaderByMainId(mainId) {
  const loaders = await listLoaders();
  return loaders.find((loader) => loader.mainId === mainId) || null;
}

export async function getLoader(id) {
  const loaders = await listLoaders();
  return (
    loaders.find((loader) => loader.proId === id) ||
    loaders.find((loader) => !loader.proId && loader.id === id) ||
    null
  );
}

export async function getLoaderSource(loader) {
  assertStorage();
  return readText(loader.sourcePath);
}