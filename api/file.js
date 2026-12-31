// /files/v1/{id}.lua
// Browser + projectId or loaderId -> page with the loadstring
// Executor + projectId -> project.lua, picks a loader by Place ID
// Executor + loaderId -> proA.lua
// Executor + mainId + unlock token -> encrypted main
import {
  consumeUnlockUse,
  getLoaderSource,
  listLoaders,
  listProjects,
} from "./_store.js";
import {
  encryptSource,
  escapeHtml,
  isBlockedBotRequest,
  isBrowserRequest,
  minuteKeyForUnlock,
  proASource,
  projectSource,
  publicLoader,
  publicProject,
  setNoStore,
  unlockTokenUseKey,
  verifyUnlockToken,
  watermarkSource,
} from "./_shared.js";

function requestUrl(req) {
  return new URL(req.url || "/", "https://luau-pro.vercel.app");
}

function requestedId(req) {
  const url = requestUrl(req);
  const raw =
    req.query?.file ||
    req.query?.id ||
    url.searchParams.get("file") ||
    url.pathname.split("/").filter(Boolean).pop() ||
    "";
  return decodeURIComponent(String(raw)).replace(/\.lua$/i, "");
}

function requestedToken(req) {
  return req.query?.t || requestUrl(req).searchParams.get("t") || "";
}

function sendText(res, status, text) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(status).send(text);
}

function sendHtml(res, status, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(status).send(html);
}

function pageShell(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
    * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 20px;
    background: #050505;
    color: #f5f5f5;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  main {
    width: min(560px, 100%);
    border: 1px solid rgba(255,255,255,.14);
    border-radius: 18px;
    padding: 22px;
    background: rgba(255,255,255,.06);
  }
  h1 { margin: 0 0 8px; font-size: 28px; overflow-wrap: anywhere; }
  p { margin: 0 0 16px; color: rgba(255,255,255,.68); overflow-wrap: anywhere; }
  textarea {
    width: 100%;
    min-height: 76px;
    resize: vertical;
    border: 1px solid rgba(255,255,255,.16);
    border-radius: 12px;
    padding: 12px;
    background: rgba(0,0,0,.42);
    color: #fff;
    font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  button {
    width: 100%;
    margin-top: 12px;
    border: 0;
    border-radius: 12px;
    padding: 13px 16px;
    background: #fff;
    color: #000;
    font-weight: 700;
    cursor: pointer;
  }
</style>
</head>
<body>
<main>${body}</main>
</body>
</html>`;
}

function itemPage(item, kind) {
  return pageShell(
    item.name,
    `<h1>${escapeHtml(item.name)}</h1>
<p>${escapeHtml(kind)} ID ${escapeHtml(item.id)}</p>
<p>Copy the loadstring, then run it.</p>
<textarea id="loadstring" readonly>${escapeHtml(item.loadstring)}</textarea>
<button id="copy" type="button">Copy loadstring</button>
<script>
  const button = document.getElementById("copy");
  const field = document.getElementById("loadstring");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      button.textContent = "Copied";
    } catch {
      field.select();
      document.execCommand("copy");
      button.textContent = "Copied";
    }
    setTimeout(() => { button.textContent = "Copy loadstring"; }, 1400);
  });
</script>`
  );
}

function blockedPage() {
  return pageShell(
    "Blocked",
    `<h1>Blocked</h1><p>main.lua is not opened directly from a browser.</p>`
  );
}

export default async function handler(req, res) {
  setNoStore(res);

  try {
    const id = requestedId(req);
    const browser = isBrowserRequest(req);
    const [projects, loaders] = await Promise.all([
      listProjects(),
      listLoaders(),
    ]);

    const mainLoader = loaders.find((loader) => loader.mainId === id);
    if (mainLoader) {
      if (browser) return sendHtml(res, 403, blockedPage());
      if (isBlockedBotRequest(req)) {
        return sendText(res, 403, "-- PROTECTION_BLOCKED\n");
      }

      const token = requestedToken(req);
      const parsedToken = verifyUnlockToken(mainLoader, token);
      if (!parsedToken) {
        return sendText(res, 403, "-- PROTECTION_BLOCKED\n");
      }

      const useKey = unlockTokenUseKey(mainLoader, token, "cipher");
      if (!useKey || !(await consumeUnlockUse(useKey))) {
        return sendText(res, 403, "-- PROTECTION_BLOCKED\n");
      }

      const source = await getLoaderSource(mainLoader);
      if (source === null) return sendText(res, 404, "-- main.lua not found\n");

      const watermarked = watermarkSource(source, parsedToken.keyId);
      const encrypted = encryptSource(
        watermarked,
        minuteKeyForUnlock(mainLoader, parsedToken)
      );
      return sendText(res, 200, encrypted + "\n");
    }

    const project = projects.find((item) => item.id === id) || null;
    const loader = loaders.find((item) => item.proId === id) || null;

    // A new project id runs project.lua. An old unsplit record keeps
    // running its loader directly until the first change splits it.
    if (project && !project.legacy) {
      if (browser) {
        return sendHtml(res, 200, itemPage(publicProject(project), "Project"));
      }
      if (isBlockedBotRequest(req)) {
        return sendText(res, 403, "-- PROTECTION_BLOCKED\n");
      }
      return sendText(res, 200, projectSource(project, project.loaders || []));
    }

    if (loader) {
      if (browser) {
        return sendHtml(res, 200, itemPage(publicLoader(loader), "Loader"));
      }
      if (isBlockedBotRequest(req)) {
        return sendText(res, 403, "-- PROTECTION_BLOCKED\n");
      }

      const ownerProject =
        projects.find((item) => item.id === loader.projectId) || project;
      // Old unsplit loaders have no supportAll field. Universal old
      // loaders support all games, old One/Multi loaders stay restricted.
      const supportAll = loader.projectId
        ? Boolean(loader.supportAll)
        : loader.type === "universal" || !(loader.placeIds || []).length;
      return sendText(
        res,
        200,
        proASource({
          ...loader,
          supportAll,
          fallbackType:
            ownerProject?.fallbackType || loader.fallbackType || "kick",
          fallbackText:
            ownerProject?.fallbackText || loader.fallbackText || "",
        })
      );
    }

    if (browser) {
      return sendHtml(
        res,
        404,
        pageShell("Not found", "<h1>Not found</h1><p>This ID does not exist.</p>")
      );
    }
    return sendText(res, 404, "-- not found\n");
  } catch (error) {
    const status = Number(error?.statusCode || 500);
    const message = String(error?.message || "Server error.");
    if (isBrowserRequest(req)) {
      return sendHtml(
        res,
        status,
        pageShell("Error", `<h1>Error</h1><p>${escapeHtml(message)}</p>`)
      );
    }
    return sendText(res, status, "-- " + message.replaceAll("\n", " ") + "\n");
  }
}