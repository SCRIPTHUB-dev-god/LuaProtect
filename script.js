const searchInput = document.getElementById("searchInput");
const openBuildButton = document.getElementById("openBuildButton");
const closeBuildButton = document.getElementById("closeBuildButton");
const buildPage = document.getElementById("buildPage");
const buildForm = document.getElementById("buildForm");
const loaderNameInput = document.getElementById("loaderNameInput");
const mainLuaInput = document.getElementById("mainLuaInput");
const publishButton = document.getElementById("publishButton");
const buildError = document.getElementById("buildError");
const loaderList = document.getElementById("loaderList");
const emptyState = document.getElementById("emptyState");
const statusText = document.getElementById("statusText");

let loaders = [];
let publishing = false;

function loadstringFor(loader) {
  if (loader.loadstring) {
    return loader.loadstring;
  }
  return 'loadstring(game:HttpGet("https://luau-pro.vercel.app/files/v1/' + loader.id + '.lua"))()';
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Request failed (" + response.status + ")");
  }
  return data;
}

function createCard(loader) {
  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card-head";

  const title = document.createElement("h2");
  title.textContent = loader.name;

  const fileName = document.createElement("span");
  fileName.textContent = loader.id + ".lua";

  head.append(title, fileName);

  const codeRow = document.createElement("div");
  codeRow.className = "code-row";

  const code = document.createElement("code");
  code.textContent = loadstringFor(loader);

  const copyButton = document.createElement("button");
  copyButton.className = "copy-button";
  copyButton.type = "button";
  copyButton.textContent = "Copy";
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      copyButton.textContent = "Copied";
    } catch {
      copyButton.textContent = "Failed";
    }
    setTimeout(() => {
      copyButton.textContent = "Copy";
    }, 1200);
  });

  codeRow.append(code, copyButton);
  card.append(head, codeRow);
  return card;
}

function renderLoaders() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = loaders.filter((loader) => {
    return loader.name.toLowerCase().includes(query) || loader.id.toLowerCase().includes(query);
  });

  loaderList.replaceChildren(...filtered.map(createCard));
  emptyState.hidden = filtered.length !== 0;
  emptyState.textContent = query
    ? "No loaders match your search."
    : "No loaders yet. Click + to build one.";
  statusText.textContent = filtered.length + (filtered.length === 1 ? " loader" : " loaders");
}

async function loadLoaders() {
  try {
    const response = await fetch("/api/loaders", {
      headers: { Accept: "application/json" },
    });
    const data = await readJson(response);
    loaders = Array.isArray(data.loaders) ? data.loaders : [];
    renderLoaders();
  } catch (error) {
    loaders = [];
    loaderList.replaceChildren();
    emptyState.hidden = true;
    statusText.textContent = error.message;
  }
}

function openBuildPage() {
  buildError.hidden = true;
  buildError.textContent = "";
  buildPage.hidden = false;
  document.body.classList.add("no-scroll");
  loaderNameInput.focus();
}

function closeBuildPage() {
  if (publishing) {
    return;
  }
  buildPage.hidden = true;
  document.body.classList.remove("no-scroll");
  openBuildButton.focus();
}

openBuildButton.addEventListener("click", openBuildPage);
closeBuildButton.addEventListener("click", closeBuildPage);
searchInput.addEventListener("input", renderLoaders);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !buildPage.hidden) {
    closeBuildPage();
  }
});

mainLuaInput.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") {
    return;
  }
  event.preventDefault();
  const start = mainLuaInput.selectionStart;
  const end = mainLuaInput.selectionEnd;
  mainLuaInput.setRangeText("  ", start, end, "end");
});

buildForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = loaderNameInput.value.trim();
  const source = mainLuaInput.value;

  if (!name || !source.trim()) {
    buildError.textContent = "Loader name and main.lua are required.";
    buildError.hidden = false;
    return;
  }

  publishing = true;
  publishButton.disabled = true;
  publishButton.textContent = "Publishing...";
  buildError.hidden = true;

  try {
    const response = await fetch("/api/loaders", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, source }),
    });
    const data = await readJson(response);

    loaders = [data.loader, ...loaders.filter((loader) => loader.id !== data.loader.id)];
    searchInput.value = "";
    buildForm.reset();
    publishing = false;
    closeBuildPage();
    renderLoaders();
  } catch (error) {
    buildError.textContent = error.message;
    buildError.hidden = false;
  } finally {
    publishing = false;
    publishButton.disabled = false;
    publishButton.textContent = "Publish";
  }
});

loadLoaders();