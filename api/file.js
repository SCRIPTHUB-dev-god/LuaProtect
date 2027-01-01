// Public file route, rewritten from /files/v1/{id}.lua
// Browser dapat halaman. Executor dapat proB buat project,
// proA buat loader. mainId adalah link raw main.lua tanpa protection.
import { getLoaderRawSource, listProjects } from "./_store.js";
import {
  SITE_URL,
  escapeHtml,
  isBlockedBotRequest,
  isBrowserRequest,
  loadstringFor,
  proASource,
  proBSource,
  setNoStore,
} from "./_shared.js";

function sendPage(res, status, title, id, bodyHtml) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(status).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main class="shell file-shell">
  <article class="card file-card">
    <div class="card-head">
      <h2>${escapeHtml(title)}</h2>
      <span>${escapeHtml(id)}.lua</span>
    </div>
    ${bodyHtml}
  </article>
</main>
<script src="/file.js"></script>
</body>
</html>`);
}

function sendLoadstringPage(res, item, id) {
  const loadstringText = loadstringFor(id);
  return sendPage(
    res,
    200,
    item.name || "luau pro",
    id,
    `<div class="code-row">
      <pre id="output">${escapeHtml(loadstringText)}</pre>
      <button id="copyButton" class="copy-button" type="button">Copy</button>
    </div>`
  );
}

function sendBlockedPage(res, id) {
  return sendPage(
    res,
    403,
    "Protection blocked",
    id,
    `<p>main.lua cuma bisa diambil proA dari executor yang support UNC dan sUNC 90% ke atas.</p>`
  );
}

function sendText(res, status, text) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(status).send(text);
}

async function sendRawMain(res, loader) {
  const source = await getLoaderRawSource(loader);
  if (typeof source !== "string" || source === "") {
    return sendText(res, 404, 'warn("[luau-pro] main.lua not found")');
  }
  return sendText(res, 200, source);
}

function sendNotFound(req, res, id) {
  if (isBrowserRequest(req)) {
    return sendPage(res, 404, "Not Found", id || "not-found", `<p>Not Found</p>`);
  }
  return sendText(res, 404, 'warn("[luau-pro] loader not found")');
}

export default async function handler(req, res) {
  setNoStore(res);
  res.setHeader(
    "Vary",
    "User-Agent, Accept, Sec-Fetch-Dest, Sec-Fetch-Mode"
  );

  const url = new URL(req.url || "/", SITE_URL);
  const file = String(req.query?.file || url.searchParams.get("file") || "");
  const stage = String(req.query?.stage || url.searchParams.get("stage") || "");
  if (!file.endsWith(".lua")) {
    return sendNotFound(req, res, file.replace(/\.lua$/, ""));
  }

  const id = file.slice(0, -4);

  try {
    const projects = await listProjects();
    const project = projects.find((item) => item.id === id) || null;
    const loaders = projects.flatMap((item) =>
      Array.isArray(item.loaders) ? item.loaders : []
    );
    const loader =
      loaders.find((item) => item.proId === id) ||
      loaders.find((item) => item.id === id) ||
      null;
    const mainLoader = loaders.find((item) => item.mainId === id) || null;
    const browser = isBrowserRequest(req);
    const blockedBot = isBlockedBotRequest(req);

    // proB ambil loader pakai stage ini. Penting buat loader legacy
    // yang id project dan id loader-nya sama, biar tidak muter ke proB lagi.
    if (stage === "proA" && loader) {
      if (browser) return sendLoadstringPage(res, loader, id);
      if (blockedBot) {
        return sendText(res, 403, 'warn("[luau-pro] PROTECTION_BLOCKED")');
      }
      return sendText(res, 200, proASource(loader));
    }

    if (stage === "raw" && loader) {
      return sendRawMain(res, loader);
    }

    if (project) {
      if (browser) return sendLoadstringPage(res, project, id);
      if (blockedBot) {
        return sendText(res, 403, 'warn("[luau-pro] PROTECTION_BLOCKED")');
      }
      return sendText(res, 200, proBSource(project));
    }

    if (loader) {
      if (browser) return sendLoadstringPage(res, loader, id);
      if (blockedBot) {
        return sendText(res, 403, 'warn("[luau-pro] PROTECTION_BLOCKED")');
      }
      return sendText(res, 200, proASource(loader));
    }

    if (mainLoader) {
      return sendRawMain(res, mainLoader);
    }

    return sendNotFound(req, res, id);
  } catch (error) {
    const status = Number(error?.statusCode || 500);
    const message = String(error?.message || "Loader error");
    if (isBrowserRequest(req)) {
      return sendPage(
        res,
        status,
        "Loader Error",
        id,
        `<p>${escapeHtml(message)}</p>`
      );
    }
    return sendText(
      res,
      status,
      'warn("[luau-pro] ' + message.replace(/["\r\n]+/g, " ") + '")'
    );
  }
}
