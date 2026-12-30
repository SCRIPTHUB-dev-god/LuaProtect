// Public file route, rewritten from /files/v1/{id}.lua
// Browser navigation returns a page. Other clients receive raw Lua.

import { getLoaderMeta, getLoaderSource } from "./_store.js";
import { escapeHtml, isBrowser, loadstringFor, setNoStore } from "./_shared.js";

function sendNotFound(req, res) {
  setNoStore(res);
  if (isBrowser(req)) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(404).send("<!doctype html><title>Not Found</title><p>Not Found</p>");
  }
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(404).send('warn("loader not found")');
}

export default async function handler(req, res) {
  setNoStore(res);
  res.setHeader("Vary", "User-Agent, Accept, Sec-Fetch-Dest, Sec-Fetch-Mode, X-Loader");

  const file = String(req.query.file || "");
  if (!file.endsWith(".lua")) {
    return sendNotFound(req, res);
  }

  const id = file.slice(0, -4);

  try {
    const meta = await getLoaderMeta(id);
    if (!meta) {
      return sendNotFound(req, res);
    }

    if (isBrowser(req)) {
      const loadstringText = loadstringFor(id);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(meta.name)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main class="shell file-shell">
  <article class="card file-card">
    <div class="card-head">
      <h2>${escapeHtml(meta.name)}</h2>
      <span>${escapeHtml(id)}.lua</span>
    </div>
    <div class="code-row">
      <pre id="output">${escapeHtml(loadstringText)}</pre>
      <button id="copyButton" class="copy-button" type="button">Copy</button>
    </div>
  </article>
</main>
<script src="/file.js"></script>
</body>
</html>`);
    }

    const source = await getLoaderSource(id);
    if (source === null) {
      return sendNotFound(req, res);
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send(source);
  } catch (error) {
    console.error(error);
    const status = error.code === "STORAGE_NOT_CONNECTED" ? 503 : 500;
    if (isBrowser(req)) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(status).send(
        "<!doctype html><title>Loader Error</title><p>" + escapeHtml(error.message || "Loader error") + "</p>"
      );
    }
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(status).send('warn("loader error")');
  }
}