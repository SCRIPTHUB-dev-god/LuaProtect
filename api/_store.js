// Storage system: metadata and source are separate private blobs.
// loaders/{id}/meta.json is written last and acts as the publish marker.
// loaders/{id}/main.lua contains the exact raw source.

import { get, list, put } from "@vercel/blob";
import { slugify } from "./_shared.js";

const PREFIX = "loaders/";
const ACCESS = process.env.BLOB_ACCESS === "public" ? "public" : "private";
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function assertStorage() {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    const error = new Error(
      "Storage belum kehubung. Buat Vercel Blob Private store, connect ke project ini, lalu redeploy."
    );
    error.code = "STORAGE_NOT_CONNECTED";
    throw error;
  }
}

async function readText(pathname) {
  assertStorage();
  const result = await get(pathname, {
    access: ACCESS,
    useCache: false,
  });

  if (!result || !result.stream) {
    return null;
  }

  if (typeof result.stream.getReader === "function") {
    const reader = result.stream.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }

  let text = "";
  for await (const chunk of result.stream) {
    text += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
  }
  return text;
}

export async function getLoaderMeta(id) {
  if (!ID_PATTERN.test(String(id || ""))) {
    return null;
  }
  const text = await readText(PREFIX + id + "/meta.json");
  return text ? JSON.parse(text) : null;
}

export async function getLoaderSource(id) {
  if (!ID_PATTERN.test(String(id || ""))) {
    return null;
  }
  return readText(PREFIX + id + "/main.lua");
}

export async function listLoaders() {
  assertStorage();

  const blobs = [];
  let cursor;
  do {
    const result = await list({
      prefix: PREFIX,
      limit: 1000,
      cursor,
    });
    blobs.push(...result.blobs);
    cursor = result.cursor;
  } while (cursor);

  const metaPaths = blobs
    .map((blob) => blob.pathname)
    .filter((pathname) => pathname.endsWith("/meta.json"));

  const loaders = await Promise.all(
    metaPaths.map(async (pathname) => {
      try {
        const text = await readText(pathname);
        return text ? JSON.parse(text) : null;
      } catch {
        return null;
      }
    })
  );

  return loaders
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function createLoader({ name, source }) {
  assertStorage();

  const baseId = slugify(name);

  for (let attempt = 1; attempt <= 100; attempt += 1) {
    const id = attempt === 1 ? baseId : baseId + "-" + attempt;
    const existing = await getLoaderMeta(id);
    if (existing) {
      continue;
    }

    const meta = {
      id,
      name,
      createdAt: new Date().toISOString(),
    };

    await put(PREFIX + id + "/main.lua", source, {
      access: ACCESS,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "text/plain; charset=utf-8",
    });

    await put(PREFIX + id + "/meta.json", JSON.stringify(meta), {
      access: ACCESS,
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: "application/json",
    });

    return meta;
  }

  throw new Error("Loader id is already used too many times. Use another loader name.");
}