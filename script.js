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
const buildTitle = document.getElementById("buildTitle");
const buildDescription = document.getElementById("buildDescription");
const projectType = document.getElementById("projectType");
const oneGameFields = document.getElementById("oneGameFields");
const multiGameFields = document.getElementById("multiGameFields");
const fallbackFields = document.getElementById("fallbackFields");
const onePlaceId = document.getElementById("onePlaceId");
const multiPlaceList = document.getElementById("multiPlaceList");
const newPlaceButton = document.getElementById("newPlaceButton");
const fallbackType = document.getElementById("fallbackType");
const fallbackText = document.getElementById("fallbackText");
const customIdPage = document.getElementById("customIdPage");
const customIdInput = document.getElementById("customIdInput");
const customIdError = document.getElementById("customIdError");
const cancelCustomId = document.getElementById("cancelCustomId");
const saveCustomId = document.getElementById("saveCustomId");
const menuButton = document.getElementById("menuButton");
const menuOverlay = document.getElementById("menuOverlay");
const sideMenu = document.getElementById("sideMenu");
const closeMenuButton = document.getElementById("closeMenuButton");
const getStartedButton = document.getElementById("getStartedButton");
const tabViews = {
  home: document.getElementById("homeView"),
  dashboard: document.getElementById("dashboardView"),
  project: document.getElementById("projectView"),
  loader: document.getElementById("loaderView"),
  docs: document.getElementById("docsView"),
};
const sideTabs = document.querySelectorAll(".side-tab");

let loaders = [];
let publishing = false;
let editingLoaderId = null;
let customIdLoader = null;
let savingCustomId = false;
let cardMenus = [];
let activeTab = "home";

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

function openSideMenu() {
  menuOverlay.hidden = false;
  sideMenu.inert = false;
  sideMenu.classList.add("open");
  sideMenu.setAttribute("aria-hidden", "false");
  menuButton.setAttribute("aria-expanded", "true");
}

function closeSideMenu() {
  sideMenu.classList.remove("open");
  sideMenu.inert = true;
  sideMenu.setAttribute("aria-hidden", "true");
  menuButton.setAttribute("aria-expanded", "false");
  menuOverlay.hidden = true;
}

function setActiveTab(tab) {
  if (!tabViews[tab]) return;
  activeTab = tab;

  for (const [name, view] of Object.entries(tabViews)) {
    view.hidden = name !== tab;
  }

  sideTabs.forEach((button) => {
    const isActive = button.dataset.tab === tab;
    button.classList.toggle("active", isActive);
    if (isActive) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });

  refreshIcons();
}

function setupMagneticButton() {
  if (!getStartedButton) return;

  getStartedButton.addEventListener("pointermove", (event) => {
    const rect = getStartedButton.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    getStartedButton.style.transform =
      "translate(" + x * 0.25 + "px, " + y * 0.25 + "px)";
  });

  getStartedButton.addEventListener("pointerleave", () => {
    getStartedButton.style.transform = "";
  });
}

function projectTypeLabel(loader) {
  const placeIds = Array.isArray(loader.placeIds) ? loader.placeIds : [];
  if (loader.type === "one") {
    return "One Game" + (placeIds[0] ? " - Place ID " + placeIds[0] : "");
  }
  if (loader.type === "multi") {
    return "Multi Game - " + placeIds.length + (placeIds.length === 1 ? " place" : " places");
  }
  return "Universal";
}

function updateProjectTypeFields() {
  const type = projectType.value;
  oneGameFields.hidden = type !== "one";
  multiGameFields.hidden = type !== "multi";
  fallbackFields.hidden = type === "universal";
}

function createMultiPlaceRow(value = "") {
  const row = document.createElement("div");
  row.className = "multi-place-row";

  const wrap = document.createElement("label");
  wrap.className = "place-input-wrap";

  const input = document.createElement("input");
  input.className = "multi-place-input";
  input.type = "text";
  input.inputMode = "numeric";
  input.placeholder = "Place ID";
  input.autocomplete = "off";
  input.value = value;

  const clearButton = document.createElement("button");
  clearButton.className = "clear-place-button";
  clearButton.type = "button";
  clearButton.setAttribute("aria-label", "Clear Place ID");
  const clearIcon = document.createElement("i");
  clearIcon.setAttribute("data-lucide", "circle-x");
  clearButton.append(clearIcon);
  clearButton.addEventListener("click", () => {
    input.value = "";
    input.focus();
  });

  const removeButton = document.createElement("button");
  removeButton.className = "remove-place-button";
  removeButton.type = "button";
  removeButton.setAttribute("aria-label", "Remove Place ID");
  const removeIcon = document.createElement("i");
  removeIcon.setAttribute("data-lucide", "x");
  removeButton.append(removeIcon);
  removeButton.addEventListener("click", () => {
    row.remove();
  });

  wrap.append(input, clearButton);
  row.append(wrap, removeButton);
  multiPlaceList.append(row);
  refreshIcons();
  return input;
}

function setMultiPlaceValues(values) {
  multiPlaceList.replaceChildren();
  for (const value of values || []) {
    createMultiPlaceRow(String(value));
  }
}

function resetProjectSettings() {
  projectType.value = "universal";
  onePlaceId.value = "";
  setMultiPlaceValues([]);
  fallbackType.value = "kick";
  fallbackText.value = "";
  updateProjectTypeFields();
}

function fillProjectSettings(loader) {
  projectType.value = loader.type || "universal";
  onePlaceId.value =
    loader.type === "one" && Array.isArray(loader.placeIds)
      ? loader.placeIds[0] || ""
      : "";
  setMultiPlaceValues(loader.type === "multi" ? loader.placeIds || [] : []);
  fallbackType.value = loader.fallbackType || "kick";
  fallbackText.value = loader.fallbackText || "";
  updateProjectTypeFields();
}

function collectProjectSettings() {
  const originalType = projectType.value;
  let type = originalType;
  let placeIds = [];

  if (type === "one") {
    const placeId = onePlaceId.value.trim();
    if (!/^\d+$/.test(placeId)) {
      throw new Error("Place ID is required for One Game.");
    }
    placeIds = [placeId];
  }

  if (type === "multi") {
    const values = [...multiPlaceList.querySelectorAll(".multi-place-input")].map(
      (input) => input.value.trim()
    );
    placeIds = [...new Set(values.filter(Boolean))];
    for (const placeId of placeIds) {
      if (!/^\d+$/.test(placeId)) {
        throw new Error("Place ID can only use numbers.");
      }
    }
    if (placeIds.length === 0) type = "universal";
  }

  return {
    settings: {
      type,
      placeIds: type === "universal" ? [] : placeIds,
      fallbackType: fallbackType.value,
      fallbackText: fallbackText.value.trim(),
    },
    convertedToUniversal: originalType === "multi" && type === "universal",
  };
}

function closeCardMenus(except = null) {
  for (const menu of cardMenus) {
    if (menu !== except) menu.hidden = true;
  }
}

function renderLoaders() {
  const query = searchInput.value.trim().toLowerCase();
  const visible = loaders.filter((loader) => {
    return (
      loader.name.toLowerCase().includes(query) ||
      loader.id.toLowerCase().includes(query) ||
      String(loader.type || "universal").includes(query) ||
      (Array.isArray(loader.placeIds) &&
        loader.placeIds.some((placeId) => String(placeId).includes(query)))
    );
  });

  loaderList.replaceChildren();
  cardMenus = [];
  emptyState.hidden = visible.length !== 0;
  emptyState.replaceChildren();
  const emptyIcon = document.createElement("i");
  emptyIcon.setAttribute("data-lucide", "package-open");
  const emptyText = document.createElement("span");
  emptyText.textContent = loaders.length ? "No project found." : "No project yet.";
  emptyState.append(emptyIcon, emptyText);

  for (const loader of visible) {
    const card = document.createElement("article");
    card.className = "loader-card";

    const cardHead = document.createElement("div");
    cardHead.className = "card-head";

    const title = document.createElement("h3");
    title.textContent = loader.name;

    const gearButton = document.createElement("button");
    gearButton.className = "gear-button";
    gearButton.type = "button";
    gearButton.setAttribute("aria-label", "Project menu");
    const gearIcon = document.createElement("i");
    gearIcon.setAttribute("data-lucide", "settings");
    gearButton.append(gearIcon);

    const cardMenu = document.createElement("div");
    cardMenu.className = "card-menu";
    cardMenu.hidden = true;
    cardMenus.push(cardMenu);

    const customIdButton = document.createElement("button");
    customIdButton.className = "menu-item";
    customIdButton.type = "button";
    setButtonContent(customIdButton, "fingerprint", "Custom ID");

    const editButton = document.createElement("button");
    editButton.className = "menu-item";
    editButton.type = "button";
    setButtonContent(editButton, "pencil", "Edit");

    gearButton.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = cardMenu.hidden;
      closeCardMenus();
      cardMenu.hidden = !willOpen;
    });

    customIdButton.addEventListener("click", (event) => {
      event.stopPropagation();
      cardMenu.hidden = true;
      openCustomId(loader);
    });

    editButton.addEventListener("click", (event) => {
      event.stopPropagation();
      cardMenu.hidden = true;
      openEditLoader(loader);
    });

    cardMenu.append(customIdButton, editButton);
    cardHead.append(title, gearButton);

    const id = document.createElement("p");
    id.className = "loader-id";
    id.textContent = loader.id;

    const meta = document.createElement("p");
    meta.className = "loader-meta";
    meta.textContent = projectTypeLabel(loader);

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
        'Delete project "' + loader.name + '"?\nIts protection and main files will be deleted too.'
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
        setStatus("Project deleted.");
      } catch (error) {
        copyButton.disabled = false;
        deleteButton.disabled = false;
        setButtonContent(deleteButton, "trash-2", "Delete");
        setStatus(error.message);
      }
    });

    actions.append(copyButton, deleteButton);
    card.append(cardHead, cardMenu, id, meta, output, actions);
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
  editingLoaderId = null;
  buildTitle.textContent = "Create Project";
  buildDescription.textContent = "Add a project name, choose a type, then add main.lua.";
  loaderName.value = "";
  mainSource.value = "";
  mainSource.placeholder = "-- main.lua";
  resetProjectSettings();
  setButtonContent(publishButton, "rocket", "Publish");
  buildPage.hidden = false;
  buildError.textContent = "";
  refreshIcons();
  loaderName.focus();
}

function openEditLoader(loader) {
  editingLoaderId = loader.id;
  buildTitle.textContent = "Edit Project";
  buildDescription.textContent =
    "The current source is hidden so your original main stays private. Leave main.lua empty if you only want to change the project settings.";
  loaderName.value = loader.name;
  mainSource.value = "";
  mainSource.placeholder = "Paste the new main.lua here";
  fillProjectSettings(loader);
  setButtonContent(publishButton, "save", "Save");
  buildPage.hidden = false;
  buildError.textContent = "";
  refreshIcons();
  loaderName.focus();
}

function closeBuildPage() {
  if (editingLoaderId) {
    loaderName.value = "";
    mainSource.value = "";
  }
  editingLoaderId = null;
  buildTitle.textContent = "Create Project";
  buildDescription.textContent = "Add a project name, choose a type, then add main.lua.";
  mainSource.placeholder = "-- main.lua";
  resetProjectSettings();
  setButtonContent(publishButton, "rocket", "Publish");
  buildPage.hidden = true;
  buildError.textContent = "";
}

function openCustomId(loader) {
  customIdLoader = loader;
  customIdInput.value = loader.id;
  customIdError.textContent = "";
  customIdPage.hidden = false;
  refreshIcons();
  customIdInput.focus();
  customIdInput.select();
}

function closeCustomId() {
  customIdPage.hidden = true;
  customIdLoader = null;
  customIdError.textContent = "";
}

async function saveCustomIdLoader() {
  if (!customIdLoader || savingCustomId) return;

  const customId = customIdInput.value.trim();
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(customId)) {
    customIdError.textContent = "Custom ID can only use 3-32 letters, numbers, - and _.";
    customIdInput.focus();
    return;
  }

  savingCustomId = true;
  saveCustomId.disabled = true;
  saveCustomId.textContent = "Saving...";
  customIdError.textContent = "";

  try {
    const response = await fetch(
      "/api/loaders?id=" + encodeURIComponent(customIdLoader.id),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customId }),
      }
    );
    const data = await readJson(response);
    const updated = data.loader || data;
    loaders = loaders.map((item) => (item.id === customIdLoader.id ? updated : item));
    closeCustomId();
    renderLoaders();
    setStatus("Custom ID saved.");
  } catch (error) {
    customIdError.textContent = error.message;
  } finally {
    savingCustomId = false;
    saveCustomId.disabled = false;
    setButtonContent(saveCustomId, "save", "Save ID");
  }
}

async function publishLoader() {
  if (publishing) return;

  const name = loaderName.value.trim();
  const source = mainSource.value;

  if (!name) {
    buildError.textContent = "Project name is required.";
    loaderName.focus();
    return;
  }
  if (!editingLoaderId && !source.trim()) {
    buildError.textContent = "main.lua is required.";
    mainSource.focus();
    return;
  }

  let collected;
  try {
    collected = collectProjectSettings();
  } catch (error) {
    buildError.textContent = error.message;
    return;
  }

  publishing = true;
  publishButton.disabled = true;
  publishButton.textContent = editingLoaderId ? "Saving..." : "Publishing...";
  buildError.textContent = "";

  try {
    const wasEditing = Boolean(editingLoaderId);
    const response = await fetch(
      wasEditing
        ? "/api/loaders?id=" + encodeURIComponent(editingLoaderId)
        : "/api/loaders",
      {
        method: wasEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, source, ...collected.settings }),
      }
    );
    const data = await readJson(response);
    const loader = data.loader || data;
    loaders = wasEditing
      ? loaders.map((item) => (item.id === loader.id ? loader : item))
      : [loader, ...loaders.filter((item) => item.id !== loader.id)];
    searchInput.value = "";
    loaderName.value = "";
    mainSource.value = "";
    closeBuildPage();
    renderLoaders();
    setStatus(
      collected.convertedToUniversal
        ? "Multi Game had no Place ID, so the project was saved as Universal."
        : wasEditing
          ? "Project updated."
          : "Project published."
    );
  } catch (error) {
    buildError.textContent = error.message;
  } finally {
    publishing = false;
    publishButton.disabled = false;
    if (editingLoaderId) {
      setButtonContent(publishButton, "save", "Save");
    } else {
      setButtonContent(publishButton, "rocket", "Publish");
    }
  }
}

searchInput.addEventListener("input", renderLoaders);
addButton.addEventListener("click", openBuildPage);
cancelBuild.addEventListener("click", closeBuildPage);
publishButton.addEventListener("click", publishLoader);
projectType.addEventListener("change", updateProjectTypeFields);
newPlaceButton.addEventListener("click", () => {
  const input = createMultiPlaceRow();
  input.focus();
});
cancelCustomId.addEventListener("click", closeCustomId);
saveCustomId.addEventListener("click", saveCustomIdLoader);
menuButton.addEventListener("click", openSideMenu);
closeMenuButton.addEventListener("click", closeSideMenu);
menuOverlay.addEventListener("click", closeSideMenu);
getStartedButton.addEventListener("click", () => {
  setActiveTab("project");
  window.scrollTo({ top: 0, behavior: "smooth" });
});
sideTabs.forEach((button) => {
  button.addEventListener("click", () => {
    setActiveTab(button.dataset.tab);
    closeSideMenu();
  });
});
document.addEventListener("click", () => closeCardMenus());
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSideMenu();
});

setupMagneticButton();
updateProjectTypeFields();
setActiveTab("home");
refreshIcons();
loadLoaders();