// Storage for published loaders in Vercel Blob.
import { del, get, list, put } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { proIdForNumber, sequenceForNumber } from "./_shared.js";

function blobAccess() {
  return process.env.BLOB_ACCESS === "public" ? "public" : "private";
}

function assertStorage() {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
    const error = new Error(
      "Storage belum kehubung. Connect Blob Private ke project ini, terus redeploy."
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
    loaderNumber: meta.loaderNumber || null,
    sequence: meta.sequence || null,
    sourcePath: meta.sourcePath || "loaders/" + folderId + "/main.lua",
  };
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

  return loaders.sort((a, b) => {
    const byDate = String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    if (byDate !== 0) return byDate;
    return Number(b.loaderNumber || 0) - Number(a.loaderNumber || 0);
  });
}

export async function createLoader({ name, source }) {
  assertStorage();

  const cleanName = String(name || "").trim();
  const cleanSource = String(source || "");

  if (!cleanName) {
    const error = new Error("Loader name is required.");
    error.statusCode = 400;
    throw error;
  }
  if (!cleanSource.trim()) {
    const error = new Error("main.lua is required.");
    error.statusCode = 400;
    throw error;
  }

  const existing = await listLoaders();
  const legacyCount = existing.filter((loader) => !loader.loaderNumber).length;
  let nextNumber =
    Math.max(
      legacyCount,
      ...existing.map((loader) => Number(loader.loaderNumber || 0))
    ) + 1;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const loaderNumber = nextNumber;
    const sequence = sequenceForNumber(loaderNumber);
    const proId = proIdForNumber(loaderNumber);

    let mainId = randomBytes(12).toString("hex");
    while (
      mainId === proId ||
      existing.some((loader) => loader.mainId === mainId || loader.proId === mainId)
    ) {
      mainId = randomBytes(12).toString("hex");
    }

    const sourcePath = "loaders/" + proId + "/main-" + mainId + ".lua";
    const metaPath = "loaders/" + proId + "/meta.json";
    const loader = {
      version: 2,
      id: proId,
      proId,
      mainId,
      loaderNumber,
      sequence,
      name: cleanName,
      proFile: "proA.lua",
      mainFile: "main.lua",
      sourcePath,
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
        nextNumber += 1;
        continue;
      }
      throw error;
    }
  }

  const error = new Error("Could not allocate a new loader id. Try Publish again.");
  error.statusCode = 409;
  throw error;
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