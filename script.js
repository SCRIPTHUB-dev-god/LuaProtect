const searchInput = document.getElementById("searchInput");
const addButton = document.getElementById("addButton");
const buildPage = document.getElementById("buildPage");
const loaderName = document.getElementById("loaderName");
const mainSource = document.getElementById("mainSource");
const publishButton = document.getElementById("publishButton");
const cancelBuild = document.getElementById("cancelBuild");
const buildError = document.getElementById("buildError");
const loaderList = document.getElementById("loaderList");
const emptyState = document.getElementById("emptyState");
const statusText = document.getElementById("statusText");

let loaders = [];
let publishing = false;

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function setButtonContent(button, icon, text) {
  button.replaceChildren();
  const iconElement = document.createElement("i");
  iconElement.setAttribute("data-lucide", icon);
  const label = document.createElement("span");
  label.textContent = text;
  button.append(iconElement, label);
  refreshIcons();
}

function loadstringFor(loader) {
  if (loader.loadstring) return loader.loadstring;
  return 'loadstring(game:HttpGet("https://luau-pro.vercel.app/files/v1/' + loader.id + '.lua"))()';
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function setStatus(message) {
  statusText.textContent = message || "";
}

function renderLoaders() {
  const query = searchInput.value.trim().toLowerCase();
  const visible = loaders.filter((loader) => {
    return (
      loader.name.toLowerCase().includes(query) ||
      loader.id.toLowerCase().includes(query)
    );
  });

  loaderList.replaceChildren();
  emptyState.hidden = visible.length !== 0;
  emptyState.replaceChildren();
  const emptyIcon = document.createElement("i");
  emptyIcon.setAttribute("data-lucide", "package-open");
  const emptyText = document.createElement("span");
  emptyText.textContent = loaders.length ? "No loader found." : "No loader yet.";
  emptyState.append(emptyIcon, emptyText);

  for (const loader of visible) {
    const card = document.createElement("article");
    card.className = "loader-card";

    const title = document.createElement("h3");
    title.textContent = loader.name;

    const id = document.createElement("p");
    id.className = "loader-id";
    id.textContent = loader.id;

    const output = document.createElement("textarea");
    output.className = "loadstring";
    output.readOnly = true;
    output.value = loadstringFor(loader);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const copyButton = document.createElement("button");
    copyButton.className = "button copy-button";
    copyButton.type = "button";
    setButtonContent(copyButton, "copy", "Copy");

    const deleteButton = document.createElement("button");
    deleteButton.className = "button delete-button";
    deleteButton.type = "button";
    setButtonContent(deleteButton, "trash-2", "Delete");

    copyButton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(output.value);
      } catch {
        output.select();
        document.execCommand("copy");
      }
      setButtonContent(copyButton, "check", "Copied");
      setTimeout(() => {
        setButtonContent(copyButton, "copy", "Copy");
      }, 1400);
    });

    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        'Delete loader "' + loader.name + '"?\nproA.lua and main.lua will be deleted too.'
      );
      if (!confirmed) return;

      copyButton.disabled = true;
      deleteButton.disabled = true;
      deleteButton.textContent = "Deleting...";
      setStatus("");

      try {
        const response = await fetch(
          "/api/loaders?id=" + encodeURIComponent(loader.id),
          { method: "DELETE" }
        );
        await readJson(response);
        loaders = loaders.filter((item) => item.id !== loader.id);
        renderLoaders();
        setStatus("Loader deleted.");
      } catch (error) {
        copyButton.disabled = false;
        deleteButton.disabled = false;
        setButtonContent(deleteButton, "trash-2", "Delete");
        setStatus(error.message);
      }
    });

    actions.append(copyButton, deleteButton);
    card.append(title, id, output, actions);
    loaderList.append(card);
  }

  refreshIcons();
}

async function loadLoaders() {
  setStatus("Loading...");
  try {
    const response = await fetch("/api/loaders");
    const data = await readJson(response);
    loaders = Array.isArray(data.loaders) ? data.loaders : [];
    renderLoaders();
    setStatus("");
  } catch (error) {
    loaders = [];
    renderLoaders();
    setStatus(error.message);
  }
}

function openBuildPage() {
  buildPage.hidden = false;
  buildError.textContent = "";
  refreshIcons();
  loaderName.focus();
}

function closeBuildPage() {
  buildPage.hidden = true;
  buildError.textContent = "";
}

async function publishLoader() {
  if (publishing) return;

  const name = loaderName.value.trim();
  const source = mainSource.value;

  if (!name) {
    buildError.textContent = "Loader name is required.";
    loaderName.focus();
    return;
  }
  if (!source.trim()) {
    buildError.textContent = "main.lua is required.";
    mainSource.focus();
    return;
  }

  publishing = true;
  publishButton.disabled = true;
  publishButton.textContent = "Publishing...";
  buildError.textContent = "";

  try {
    const response = await fetch("/api/loaders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, source }),
    });
    const data = await readJson(response);
    const loader = data.loader || data;
    loaders = [loader, ...loaders.filter((item) => item.id !== loader.id)];
    searchInput.value = "";
    loaderName.value = "";
    mainSource.value = "";
    closeBuildPage();
    renderLoaders();
    setStatus("Loader published.");
  } catch (error) {
    buildError.textContent = error.message;
  } finally {
    publishing = false;
    publishButton.disabled = false;
    setButtonContent(publishButton, "rocket", "Publish");
  }
}

searchInput.addEventListener("input", renderLoaders);
addButton.addEventListener("click", openBuildPage);
cancelBuild.addEventListener("click", closeBuildPage);
publishButton.addEventListener("click", publishLoader);

refreshIcons();
loadLoaders();