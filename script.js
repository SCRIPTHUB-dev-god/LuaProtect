const searchInput = document.getElementById("searchInput");
const addButton = document.getElementById("addButton");
const buildPage = document.getElementById("buildPage");
const projectName = document.getElementById("projectName");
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
const keylessToggle = document.getElementById("keylessToggle");
const keylessHint = document.getElementById("keylessHint");
const loaderPage = document.getElementById("loaderPage");
const loaderTitle = document.getElementById("loaderTitle");
const loaderDescription = document.getElementById("loaderDescription");
const loaderName = document.getElementById("loaderName");
const supportDropdown = document.getElementById("supportDropdown");
const gameSupportButton = document.getElementById("gameSupportButton");
const gameSupportSummary = document.getElementById("gameSupportSummary");
const gameSupportPanel = document.getElementById("gameSupportPanel");
const loaderMainSource = document.getElementById("loaderMainSource");
const enablePrintToggle = document.getElementById("enablePrintToggle");
const loaderError = document.getElementById("loaderError");
const cancelLoader = document.getElementById("cancelLoader");
const saveLoader = document.getElementById("saveLoader");
const allLoaderPage = document.getElementById("allLoaderPage");
const allLoaderSubtitle = document.getElementById("allLoaderSubtitle");
const allLoaderEmpty = document.getElementById("allLoaderEmpty");
const allLoaderList = document.getElementById("allLoaderList");
const closeAllLoader = document.getElementById("closeAllLoader");
const closeAllLoaderTop = document.getElementById("closeAllLoaderTop");
const customIdPage = document.getElementById("customIdPage");
const customIdDescription = document.getElementById("customIdDescription");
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

let projects = [];
let publishingProject = false;
let editingProjectId = null;
let loaderProjectId = null;
let editingLoaderId = null;
let editingLoaderSourceLoaded = true;
const ENABLE_PRINT_OFF_MARKER = "--[[luau-pro-enable-print:false]]";
let savingLoader = false;
let allLoaderProjectId = null;
let customIdTarget = null;
let savingCustomId = false;
let reprotectingLoaderId = null;
let cardMenus = [];
let activeTab = "home";
let gameSupport = {
  project: null,
  supportAll: true,
  selected: new Set(),
};
let lucideFallbackLoading = false;
let lucideFallbackFailed = false;

const ICON_FALLBACKS = {
  menu: "☰",
  x: "×",
  plus: "+",
  copy: "⧉",
  check: "✓",
  "trash-2": "⌫",
  settings: "⚙",
  fingerprint: "◎",
  pencil: "✎",
  layers: "▦",
  "package-open": "□",
  "circle-x": "×",
  search: "⌕",
  "arrow-right": "→",
  "shield-check": "✓",
  "key-round": "⚿",
  sparkles: "✦",
  home: "⌂",
  "layout-dashboard": "▦",
  folder: "▱",
  "folder-open": "▱",
  "file-code": "</>",
  "file-code-2": "</>",
  "book-open": "▤",
  lock: "⚿",
  "chevron-down": "⌄",
  save: "✓",
};

function showElement(element) {
  if (!element) return;
  element.hidden = false;
  element.style.display = "";
}

function hideElement(element) {
  if (!element) return;
  element.hidden = true;
  element.style.display = "none";
}

function setElementHidden(element, hidden) {
  if (hidden) {
    hideElement(element);
  } else {
    showElement(element);
  }
}

function on(element, event, handler) {
  if (element) element.addEventListener(event, handler);
}

function applyIconFallbacks() {
  document.querySelectorAll("i[data-lucide]").forEach((icon) => {
    const fallback = document.createElement("span");
    fallback.className = "icon-fallback";
    fallback.textContent = ICON_FALLBACKS[icon.dataset.lucide] || "•";
    icon.replaceWith(fallback);
  });
}

let refreshIconsQueued = false;
function refreshIcons() {
  if (refreshIconsQueued) return;
  refreshIconsQueued = true;
  const run = () => {
    refreshIconsQueued = false;
    refreshIconsNow();
  };
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(run);
  } else {
    run();
  }
}

function refreshIconsNow() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
    return;
  }
  if (lucideFallbackFailed) {
    applyIconFallbacks();
    return;
  }
  if (lucideFallbackLoading) return;
  lucideFallbackLoading = true;
  const script = document.createElement("script");
  script.src = "https://cdn.jsdelivr.net/npm/lucide@0.468.0/dist/umd/lucide.min.js";
  script.onload = () => {
    lucideFallbackLoading = false;
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    } else {
      lucideFallbackFailed = true;
      applyIconFallbacks();
    }
  };
  script.onerror = () => {
    lucideFallbackLoading = false;
    lucideFallbackFailed = true;
    applyIconFallbacks();
  };
  document.head.append(script);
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

function setIconOnly(button, icon) {
  button.replaceChildren();
  const iconElement = document.createElement("i");
  iconElement.setAttribute("data-lucide", icon);
  button.append(iconElement);
  refreshIcons();
}

function loadstringFor(item) {
  if (item.loadstring) return item.loadstring;
  return 'loadstring(game:HttpGet("https://luau-pro.vercel.app/files/v1/' + item.id + '.lua"))()';
}

function mainLoadstringFor(loader) {
  if (loader.mainLoadstring) return loader.mainLoadstring;
  if (loader.mainId) {
    return 'loadstring(game:HttpGet("https://luau-pro.vercel.app/files/v1/' + loader.mainId + '.lua"))()';
  }
  return 'loadstring(game:HttpGet("https://luau-pro.vercel.app/files/v1/' + loader.id + '.lua?stage=raw"))()';
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function setStatus(message) {
  if (statusText) statusText.textContent = message || "";
}

function projectById(id) {
  return projects.find((project) => project.id === id) || null;
}

function openSideMenu() {
  showElement(menuOverlay);
  if (sideMenu) {
    sideMenu.inert = false;
    sideMenu.style.pointerEvents = "auto";
    sideMenu.classList.add("open");
    sideMenu.setAttribute("aria-hidden", "false");
  }
  if (menuButton) menuButton.setAttribute("aria-expanded", "true");
}

function closeSideMenu() {
  if (sideMenu) {
    sideMenu.classList.remove("open");
    sideMenu.inert = true;
    sideMenu.style.pointerEvents = "none";
    sideMenu.setAttribute("aria-hidden", "true");
  }
  if (menuButton) menuButton.setAttribute("aria-expanded", "false");
  hideElement(menuOverlay);
}

function setActiveTab(tab) {
  if (!tabViews[tab]) return;
  activeTab = tab;
  for (const [name, view] of Object.entries(tabViews)) {
    if (view) setElementHidden(view, name !== tab);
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
    getStartedButton.style.transform = "translate(" + x * 0.25 + "px, " + y * 0.25 + "px)";
  });
  getStartedButton.addEventListener("pointerleave", () => {
    getStartedButton.style.transform = "";
  });
}

function projectTypeLabel(project) {
  const placeIds = Array.isArray(project.placeIds) ? project.placeIds : [];
  if (project.type === "one") {
    return "One Game" + (placeIds[0] ? " - Place ID " + placeIds[0] : "");
  }
  if (project.type === "multi") {
    return "Multi Game - " + placeIds.length + (placeIds.length === 1 ? " place" : " places");
  }
  return "Universal";
}

function projectMetaLabel(project) {
  const loaderCount = Array.isArray(project.loaders) ? project.loaders.length : 0;
  return projectTypeLabel(project) + " - " + (project.keyless === false ? "Key" : "Keyless") + " - " + loaderCount + (loaderCount === 1 ? " loader" : " loaders");
}

function supportLabel(loader) {
  const placeIds = Array.isArray(loader.placeIds) ? loader.placeIds : [];
  if (loader.supportAll) return "All games";
  if (placeIds.length === 1) return "Place ID " + placeIds[0];
  if (placeIds.length > 1) return placeIds.length + " games - " + placeIds.join(", ");
  return "No game selected";
}

function updateProjectTypeFields() {
  if (!projectType) return;
  const type = projectType.value;
  setElementHidden(oneGameFields, type !== "one");
  setElementHidden(multiGameFields, type !== "multi");
  setElementHidden(fallbackFields, type === "universal");
}

function updateKeylessHint() {
  if (!keylessToggle || !keylessHint) return;
  keylessHint.textContent = keylessToggle.checked ? "Executor must support UNC and sUNC 90% or above." : "Key system is coming soon. For now executor must support UNC and sUNC 90% or above.";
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
  keylessToggle.checked = true;
  updateProjectTypeFields();
  updateKeylessHint();
}

function fillProjectSettings(project) {
  projectType.value = project.type || "universal";
  onePlaceId.value = project.type === "one" && Array.isArray(project.placeIds) ? project.placeIds[0] || "" : "";
  setMultiPlaceValues(project.type === "multi" ? project.placeIds || [] : []);
  fallbackType.value = project.fallbackType || "kick";
  fallbackText.value = project.fallbackText || "";
  keylessToggle.checked = project.keyless !== false;
  updateProjectTypeFields();
  updateKeylessHint();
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
    const values = [...multiPlaceList.querySelectorAll(".multi-place-input")].map((input) => input.value.trim());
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
      keyless: keylessToggle.checked,
    },
    convertedToUniversal: originalType === "multi" && type === "universal",
  };
}

function updateGameSupportSummary() {
  if (!gameSupportSummary) return;
  const project = gameSupport.project;
  if (!project || project.type === "universal" || gameSupport.supportAll) {
    gameSupportSummary.textContent = "All games";
    return;
  }
  const selected = [...gameSupport.selected];
  if (selected.length === 0) {
    gameSupportSummary.textContent = "Select games";
  } else if (selected.length === 1) {
    gameSupportSummary.textContent = "Place ID " + selected[0];
  } else {
    gameSupportSummary.textContent = selected.length + " games selected";
  }
}

function renderGameSupportOptions() {
  const project = gameSupport.project;
  if (!gameSupportPanel) return;
  gameSupportPanel.replaceChildren();
  if (!project) return;
  function addOption(label, checked, disabled, onChange) {
    const option = document.createElement("label");
    option.className = "support-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = checked;
    checkbox.disabled = disabled;
    checkbox.addEventListener("change", () => onChange(checkbox.checked));
    const text = document.createElement("span");
    text.textContent = label;
    option.append(checkbox, text);
    gameSupportPanel.append(option);
  }
  const projectPlaceIds = (project.placeIds || []).map(String);
  if (project.type === "universal" || projectPlaceIds.length === 0) {
    addOption("All games", true, true, () => {});
    updateGameSupportSummary();
    return;
  }
  addOption("All games", gameSupport.supportAll, false, (checked) => {
    gameSupport.supportAll = checked;
    gameSupport.selected = checked ? new Set(projectPlaceIds) : new Set();
    renderGameSupportOptions();
  });
  for (const placeId of projectPlaceIds) {
    const checked = gameSupport.supportAll || gameSupport.selected.has(placeId);
    addOption("Place ID " + placeId, checked, false, (isChecked) => {
      if (gameSupport.supportAll && !isChecked) {
        gameSupport.supportAll = false;
        gameSupport.selected = new Set(projectPlaceIds.filter((id) => id !== placeId));
      } else if (isChecked) {
        gameSupport.selected.add(placeId);
        if (gameSupport.selected.size === projectPlaceIds.length) {
          gameSupport.supportAll = true;
        }
      } else {
        gameSupport.selected.delete(placeId);
        gameSupport.supportAll = false;
      }
      renderGameSupportOptions();
    });
  }
  updateGameSupportSummary();
}

function setupGameSupport(project, loader = null) {
  const projectPlaceIds = (project.placeIds || []).map(String);
  if (project.type === "universal" || projectPlaceIds.length === 0) {
    gameSupport = { project, supportAll: true, selected: new Set() };
  } else if (loader) {
    const selected = new Set((loader.placeIds || []).map(String).filter((placeId) => projectPlaceIds.includes(placeId)));
    gameSupport = {
      project,
      supportAll: Boolean(loader.supportAll) || selected.size === projectPlaceIds.length,
      selected: loader.supportAll ? new Set(projectPlaceIds) : selected,
    };
  } else {
    gameSupport = { project, supportAll: true, selected: new Set(projectPlaceIds) };
  }
  hideElement(gameSupportPanel);
  if (gameSupportButton) {
    gameSupportButton.setAttribute("aria-expanded", "false");
  }
  renderGameSupportOptions();
}

function collectGameSupport() {
  const project = gameSupport.project;
  if (!project || project.type === "universal") {
    return { supportAll: true, placeIds: [] };
  }
  const projectPlaceIds = (project.placeIds || []).map(String);
  if (projectPlaceIds.length === 0) {
    return { supportAll: true, placeIds: [] };
  }
  const placeIds = gameSupport.supportAll ? projectPlaceIds : [...gameSupport.selected].filter((placeId) => projectPlaceIds.includes(placeId));
  if (placeIds.length === 0) {
    throw new Error("Select at least one supported game.");
  }
  return { supportAll: gameSupport.supportAll, placeIds };
}

function closeCardMenus(except = null) {
  for (const menu of cardMenus) {
    if (menu !== except) hideElement(menu);
  }
}

async function copyLoadstring(output, button) {
  try {
    await navigator.clipboard.writeText(output.value);
  } catch {
    output.select();
    document.execCommand("copy");
  }
  setButtonContent(button, "check", "Copied");
  setTimeout(() => {
    setButtonContent(button, "copy", "Copy");
  }, 1400);
}

function createGearMenu(items) {
  const gearButton = document.createElement("button");
  gearButton.className = "gear-button";
  gearButton.type = "button";
  gearButton.setAttribute("aria-label", "Menu");
  const gearIcon = document.createElement("i");
  gearIcon.setAttribute("data-lucide", "settings");
  gearButton.append(gearIcon);
  const cardMenu = document.createElement("div");
  cardMenu.className = "card-menu";
  hideElement(cardMenu);
  cardMenus.push(cardMenu);
  for (const item of items) {
    const button = document.createElement("button");
    button.className = "menu-item";
    button.type = "button";
    setButtonContent(button, item.icon, item.label);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      hideElement(cardMenu);
      item.onClick();
    });
    cardMenu.append(button);
  }
  gearButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const willOpen = cardMenu.hidden;
    closeCardMenus();
    setElementHidden(cardMenu, !willOpen);
    refreshIcons();
  });
  return { gearButton, cardMenu };
}

function createCopyDeleteActions(output, onDelete) {
  const actions = document.createElement("div");
  actions.className = "card-actions";
  const copyButton = document.createElement("button");
  copyButton.className = "button copy-button";
  copyButton.type = "button";
  setButtonContent(copyButton, "copy", "Copy");
  copyButton.addEventListener("click", () => copyLoadstring(output, copyButton));
  const deleteButton = document.createElement("button");
  deleteButton.className = "button delete-button";
  deleteButton.type = "button";
  deleteButton.setAttribute("aria-label", "Delete");
  setIconOnly(deleteButton, "trash-2");
  deleteButton.addEventListener("click", () => onDelete(copyButton, deleteButton));
  actions.append(copyButton, deleteButton);
  return actions;
}

function createCopyAction(output) {
  const actions = document.createElement("div");
  actions.className = "card-actions";
  const copyButton = document.createElement("button");
  copyButton.className = "button copy-button";
  copyButton.type = "button";
  setButtonContent(copyButton, "copy", "Copy");
  copyButton.addEventListener("click", () => copyLoadstring(output, copyButton));
  actions.append(copyButton);
  return actions;
}

function renderProjects() {
  if (!searchInput || !loaderList || !emptyState) return;
  const query = searchInput.value.trim().toLowerCase();
  const visible = projects.filter((project) => {
    return project.name.toLowerCase().includes(query) || project.id.toLowerCase().includes(query) || String(project.type || "universal").includes(query) || (Array.isArray(project.placeIds) && project.placeIds.some((placeId) => String(placeId).includes(query)));
  });
  loaderList.replaceChildren();
  cardMenus = cardMenus.filter((menu) => allLoaderList && allLoaderList.contains(menu));
  setElementHidden(emptyState, visible.length !== 0);
  emptyState.replaceChildren();
  const emptyIcon = document.createElement("i");
  emptyIcon.setAttribute("data-lucide", "package-open");
  const emptyText = document.createElement("span");
  emptyText.textContent = projects.length ? "No project found." : "No project yet.";
  emptyState.append(emptyIcon, emptyText);
  for (const project of visible) {
    const card = document.createElement("article");
    card.className = "loader-card";
    const cardHead = document.createElement("div");
    cardHead.className = "card-head";
    const title = document.createElement("h3");
    title.textContent = project.name;
    const { gearButton, cardMenu } = createGearMenu([
      {
        icon: "fingerprint",
        label: "Custom ID",
        onClick: () => openCustomId("project", project),
      },
      {
        icon: "pencil",
        label: "Edit",
        onClick: () => openEditProject(project),
      },
    ]);
    cardHead.append(title, gearButton);
    const id = document.createElement("p");
    id.className = "loader-id";
    id.textContent = project.id;
    const meta = document.createElement("p");
    meta.className = "loader-meta";
    meta.textContent = projectMetaLabel(project);
    const output = document.createElement("textarea");
    output.className = "loadstring";
    output.readOnly = true;
    output.value = loadstringFor(project);
    const actions = createCopyDeleteActions(output, async (copyButton, deleteButton) => {
      const confirmed = window.confirm('Delete project "' + project.name + '"?\nEvery loader inside this project will be deleted too.');
      if (!confirmed) return;
      copyButton.disabled = true;
      deleteButton.disabled = true;
      setStatus("");
      try {
        const response = await fetch("/api/projects?id=" + encodeURIComponent(project.id), { method: "DELETE" });
        await readJson(response);
        if (allLoaderProjectId === project.id) closeAllLoaderPage();
        await loadProjects();
        setStatus("Project and its loaders deleted.");
      } catch (error) {
        copyButton.disabled = false;
        deleteButton.disabled = false;
        setStatus(error.message);
      }
    });
    const projectButtons = document.createElement("div");
    projectButtons.className = "project-card-buttons";
    const createLoaderButton = document.createElement("button");
    createLoaderButton.className = "button primary";
    createLoaderButton.type = "button";
    setButtonContent(createLoaderButton, "plus", "Create Loader");
    createLoaderButton.addEventListener("click", () => openCreateLoader(project));
    const loaderCount = Array.isArray(project.loaders) ? project.loaders.length : 0;
    const seeAllButton = document.createElement("button");
    seeAllButton.className = "button ghost";
    seeAllButton.type = "button";
    setButtonContent(seeAllButton, "layers", "See All Loader (" + loaderCount + ")");
    seeAllButton.addEventListener("click", () => openAllLoader(project));
    projectButtons.append(createLoaderButton, seeAllButton);
    card.append(cardHead, cardMenu, id, meta, output, actions, projectButtons);
    loaderList.append(card);
  }
  refreshIcons();
}


async function reprotectLoaderItem(project, loader) {
  if (reprotectingLoaderId) return;
  const confirmed = window.confirm(
    'Reprotect loader "' + loader.name + '"?\n\n' +
    "main.lua will get a new raw loadstring. If main.lua is a loadstring, " +
    "it stays a loadstring. The loader loadstring stays the same."
  );
  if (!confirmed) return;
  reprotectingLoaderId = loader.id;
  setStatus("Reprotecting loader...");
  try {
    const response = await fetch(
      "/api/loaders?id=" + encodeURIComponent(loader.id),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reprotect" }),
      }
    );
    const data = await readJson(response);
    await loadProjects();
    if (allLoaderPage && !allLoaderPage.hidden) renderAllLoaders();
    setStatus(
      data.sourceChanged
        ? "Loader reprotected. main.lua is back to the original code with a new raw loadstring."
        : "Loader reprotected. main.lua got a new raw loadstring."
    );
  } catch (error) {
    setStatus(error.message);
  } finally {
    reprotectingLoaderId = null;
  }
}

function renderAllLoaders() {
  if (!allLoaderList || !allLoaderEmpty || !allLoaderSubtitle) return;
  const project = projectById(allLoaderProjectId);
  allLoaderList.replaceChildren();
  cardMenus = cardMenus.filter((menu) => loaderList && loaderList.contains(menu));
  if (!project) {
    allLoaderSubtitle.textContent = "Project not found.";
    showElement(allLoaderEmpty);
    allLoaderEmpty.textContent = "Project not found.";
    return;
  }
  const loaders = Array.isArray(project.loaders) ? project.loaders : [];
  allLoaderSubtitle.textContent = project.name + " - " + loaders.length + (loaders.length === 1 ? " loader" : " loaders");
  setElementHidden(allLoaderEmpty, loaders.length !== 0);
  allLoaderEmpty.replaceChildren();
  const emptyIcon = document.createElement("i");
  emptyIcon.setAttribute("data-lucide", "package-open");
  const emptyText = document.createElement("span");
  emptyText.textContent = "No loader yet.";
  allLoaderEmpty.append(emptyIcon, emptyText);
  for (const loader of loaders) {
    const item = document.createElement("article");
    item.className = "all-loader-item";
    const cardHead = document.createElement("div");
    cardHead.className = "card-head";
    const title = document.createElement("h3");
    title.textContent = loader.name;
    const { gearButton, cardMenu } = createGearMenu([
      {
        icon: "fingerprint",
        label: "Custom ID",
        onClick: () => openCustomId("loader", loader, project),
      },
      {
        icon: "shield-check",
        label: "Reprotect",
        onClick: () => reprotectLoaderItem(project, loader),
      },
      {
        icon: "pencil",
        label: "Edit",
        onClick: () => openEditLoader(project, loader),
      },
    ]);
    cardHead.append(title, gearButton);
    const id = document.createElement("p");
    id.className = "loader-id";
    id.textContent = loader.id;
    const meta = document.createElement("p");
    meta.className = "loader-meta";
    meta.textContent = supportLabel(loader);
    const loaderLabel = document.createElement("p");
    loaderLabel.className = "loader-meta";
    loaderLabel.textContent = "Loader";
    const output = document.createElement("textarea");
    output.className = "loadstring";
    output.readOnly = true;
    output.value = loadstringFor(loader);
    const actions = createCopyDeleteActions(output, async (copyButton, deleteButton) => {
      const confirmed = window.confirm('Delete loader "' + loader.name + '"?');
      if (!confirmed) return;
      copyButton.disabled = true;
      deleteButton.disabled = true;
      try {
        const response = await fetch("/api/loaders?id=" + encodeURIComponent(loader.id), { method: "DELETE" });
        await readJson(response);
        await loadProjects();
        renderAllLoaders();
        setStatus("Loader deleted.");
      } catch (error) {
        copyButton.disabled = false;
        deleteButton.disabled = false;
        setStatus(error.message);
      }
    });
    const mainLabel = document.createElement("p");
    mainLabel.className = "loader-meta";
    mainLabel.textContent = "main.lua";
    const mainOutput = document.createElement("textarea");
    mainOutput.className = "loadstring";
    mainOutput.readOnly = true;
    mainOutput.value = mainLoadstringFor(loader);
    const mainActions = createCopyAction(mainOutput);
    item.append(
      cardHead,
      cardMenu,
      id,
      meta,
      loaderLabel,
      output,
      actions,
      mainLabel,
      mainOutput,
      mainActions
    );
    allLoaderList.append(item);
  }
  refreshIcons();
}

async function loadProjects() {
  setStatus("Loading...");
  try {
    const response = await fetch("/api/projects");
    const data = await readJson(response);
    projects = Array.isArray(data.projects) ? data.projects : [];
    renderProjects();
    setStatus("");
  } catch (error) {
    projects = [];
    renderProjects();
    setStatus(error.message);
  }
}

function openCreateProject() {
  editingProjectId = null;
  buildTitle.textContent = "Create Project";
  buildDescription.textContent = "Add a project name, choose a type, then set Keyless.";
  projectName.value = "";
  resetProjectSettings();
  setButtonContent(publishButton, "plus", "Create");
  showElement(buildPage);
  buildError.textContent = "";
  refreshIcons();
  projectName.focus();
}

function openEditProject(project) {
  editingProjectId = project.id;
  buildTitle.textContent = "Edit Project";
  buildDescription.textContent = "Change the project name, type, fallback, or Keyless.";
  projectName.value = project.name;
  fillProjectSettings(project);
  setButtonContent(publishButton, "save", "Save");
  showElement(buildPage);
  buildError.textContent = "";
  refreshIcons();
  projectName.focus();
}

function closeProjectPage() {
  editingProjectId = null;
  buildTitle.textContent = "Create Project";
  buildDescription.textContent = "Add a project name, choose a type, then set Keyless.";
  resetProjectSettings();
  setButtonContent(publishButton, "plus", "Create");
  hideElement(buildPage);
  buildError.textContent = "";
}

function openCreateLoader(project) {
  loaderProjectId = project.id;
  editingLoaderId = null;
  editingLoaderSourceLoaded = true;
  loaderTitle.textContent = "Create Loader";
  loaderDescription.textContent = "Loader for " + project.name + ". Choose game support, then add main.lua.";
  loaderName.value = "";
  loaderMainSource.value = "";
  loaderMainSource.placeholder = "-- main.lua";
  if (enablePrintToggle) enablePrintToggle.checked = true;
  setupGameSupport(project);
  setButtonContent(saveLoader, "plus", "Create Loader");
  showElement(loaderPage);
  loaderError.textContent = "";
  refreshIcons();
  loaderName.focus();
}

async function openEditLoader(project, loader) {
  closeAllLoaderPage();
  loaderProjectId = project.id;
  editingLoaderId = loader.id;
  editingLoaderSourceLoaded = typeof loader.source === "string";
  loaderTitle.textContent = "Edit Loader";
  loaderDescription.textContent = "Edit the name, game support, main.lua, and print setting.";
  loaderName.value = loader.name;
  loaderMainSource.value = typeof loader.source === "string" ? loader.source : "";
  loaderMainSource.placeholder = editingLoaderSourceLoaded ? "-- main.lua" : "Loading main.lua...";
  if (enablePrintToggle) enablePrintToggle.checked = loader.enablePrint !== false;
  setupGameSupport(project, loader);
  setButtonContent(saveLoader, "save", "Save");
  showElement(loaderPage);
  loaderError.textContent = "";
  refreshIcons();
  loaderName.focus();
  if (editingLoaderSourceLoaded) return;
  saveLoader.disabled = true;
  try {
    const response = await fetch("/api/loader-source?id=" + encodeURIComponent(loader.id));
    const data = await readJson(response);
    if (editingLoaderId !== loader.id) return;
    loaderMainSource.value = typeof data.source === "string" ? data.source : "";
    loaderMainSource.placeholder = "-- main.lua";
    if (data.hasEditSource || data.isLoadstring) {
      loaderDescription.textContent =
        "Edit the name, game support, original code, and print setting. main.lua runs from its raw loadstring after the loader exits.";
    }
    if (enablePrintToggle) enablePrintToggle.checked = data.enablePrint !== false;
    editingLoaderSourceLoaded = true;
  } catch (error) {
    if (editingLoaderId !== loader.id) return;
    loaderError.textContent = "Could not load the current main.lua. " + error.message;
  } finally {
    if (editingLoaderId === loader.id) saveLoader.disabled = false;
  }
}

function closeLoaderPage() {
  hideElement(loaderPage);
  loaderProjectId = null;
  editingLoaderId = null;
  editingLoaderSourceLoaded = true;
  loaderError.textContent = "";
  hideElement(gameSupportPanel);
}

function openAllLoader(project) {
  allLoaderProjectId = project.id;
  showElement(allLoaderPage);
  renderAllLoaders();
  refreshIcons();
}

function closeAllLoaderPage() {
  hideElement(allLoaderPage);
  allLoaderProjectId = null;
}

function openCustomId(kind, item, project = null) {
  customIdTarget = { kind, item, project };
  customIdDescription.textContent = kind === "project" ? "This project ID appears in the project loadstring." : "This loader ID appears in the loader loadstring.";
  customIdInput.value = item.id;
  customIdError.textContent = "";
  showElement(customIdPage);
  refreshIcons();
  customIdInput.focus();
  customIdInput.select();
}

function closeCustomId() {
  hideElement(customIdPage);
  customIdTarget = null;
  customIdError.textContent = "";
}

async function saveCustomIdItem() {
  if (!customIdTarget || savingCustomId) return;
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
    const endpoint = customIdTarget.kind === "project" ? "/api/projects" : "/api/loaders";
    const response = await fetch(endpoint + "?id=" + encodeURIComponent(customIdTarget.item.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customId }),
    });
    await readJson(response);
    const wasProject = customIdTarget.kind === "project";
    if (wasProject && allLoaderProjectId === customIdTarget.item.id) {
      allLoaderProjectId = customId;
    }
    closeCustomId();
    await loadProjects();
    if (allLoaderPage && !allLoaderPage.hidden) renderAllLoaders();
    setStatus("Custom ID saved.");
  } catch (error) {
    customIdError.textContent = error.message;
  } finally {
    savingCustomId = false;
    saveCustomId.disabled = false;
    setButtonContent(saveCustomId, "save", "Save ID");
  }
}

async function publishProject() {
  if (publishingProject) return;
  const name = projectName.value.trim();
  if (!name) {
    buildError.textContent = "Project name is required.";
    projectName.focus();
    return;
  }
  let collected;
  try {
    collected = collectProjectSettings();
  } catch (error) {
    buildError.textContent = error.message;
    return;
  }
  publishingProject = true;
  publishButton.disabled = true;
  publishButton.textContent = editingProjectId ? "Saving..." : "Creating...";
  buildError.textContent = "";
  try {
    const wasEditing = Boolean(editingProjectId);
    const response = await fetch(wasEditing ? "/api/projects?id=" + encodeURIComponent(editingProjectId) : "/api/projects", {
      method: wasEditing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ...collected.settings }),
    });
    await readJson(response);
    searchInput.value = "";
    projectName.value = "";
    closeProjectPage();
    await loadProjects();
    if (allLoaderPage && !allLoaderPage.hidden) renderAllLoaders();
    setStatus(collected.convertedToUniversal ? "Multi Game had no Place ID, so the project was saved as Universal." : wasEditing ? "Project updated." : "Project created.");
  } catch (error) {
    buildError.textContent = error.message;
  } finally {
    publishingProject = false;
    publishButton.disabled = false;
    if (editingProjectId) {
      setButtonContent(publishButton, "save", "Save");
    } else {
      setButtonContent(publishButton, "plus", "Create");
    }
  }
}

async function saveLoaderItem() {
  if (savingLoader || !loaderProjectId) return;
  const name = loaderName.value.trim();
  const rawSource = loaderMainSource.value;
  if (!name) {
    loaderError.textContent = "Loader name is required.";
    loaderName.focus();
    return;
  }
  if (editingLoaderId && !editingLoaderSourceLoaded) {
    loaderError.textContent = "Current main.lua is not loaded yet.";
    return;
  }
  if (!rawSource.trim()) {
    loaderError.textContent = "main.lua is required.";
    loaderMainSource.focus();
    return;
  }
  const cleanSource = rawSource.startsWith(ENABLE_PRINT_OFF_MARKER)
    ? rawSource.slice(ENABLE_PRINT_OFF_MARKER.length).replace(/^\r?\n/, "")
    : rawSource;
  const enablePrint = enablePrintToggle ? enablePrintToggle.checked : true;
  const source = enablePrint
    ? cleanSource
    : ENABLE_PRINT_OFF_MARKER + "\n" + cleanSource;
  let support;
  try {
    support = collectGameSupport();
  } catch (error) {
    loaderError.textContent = error.message;
    showElement(gameSupportPanel);
    return;
  }
  savingLoader = true;
  saveLoader.disabled = true;
  saveLoader.textContent = editingLoaderId ? "Saving..." : "Creating...";
  loaderError.textContent = "";
  try {
    const wasEditing = Boolean(editingLoaderId);
    const response = await fetch(wasEditing ? "/api/loaders?id=" + encodeURIComponent(editingLoaderId) : "/api/loaders", {
      method: wasEditing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: loaderProjectId,
        name,
        source,
        enablePrint,
        ...support,
      }),
    });
    const savedData = await readJson(response);
    const savedLoaderId =
      savedData.loader?.id || savedData.id || editingLoaderId || "";
    if (savedLoaderId) {
      const verifyResponse = await fetch(
        "/api/loader-source?id=" +
          encodeURIComponent(savedLoaderId) +
          "&t=" +
          Date.now()
      );
      const verifyData = await readJson(verifyResponse);
      if (verifyData.source !== cleanSource) {
        editingLoaderId = savedLoaderId;
        editingLoaderSourceLoaded = true;
        throw new Error(
          "Save verification failed. main.lua in database is different, try Save again."
        );
      }
    }
    closeLoaderPage();
    await loadProjects();
    if (allLoaderPage && !allLoaderPage.hidden) renderAllLoaders();
    setStatus(wasEditing ? "Loader updated." : "Loader created.");
  } catch (error) {
    loaderError.textContent = error.message;
  } finally {
    savingLoader = false;
    saveLoader.disabled = false;
    if (editingLoaderId) {
      setButtonContent(saveLoader, "save", "Save");
    } else {
      setButtonContent(saveLoader, "plus", "Create Loader");
    }
  }
}

let searchRenderTimer = null;
on(searchInput, "input", () => {
  window.clearTimeout(searchRenderTimer);
  searchRenderTimer = window.setTimeout(renderProjects, 120);
});
on(addButton, "click", openCreateProject);
on(cancelBuild, "click", closeProjectPage);
on(publishButton, "click", publishProject);
on(projectType, "change", updateProjectTypeFields);
on(keylessToggle, "change", updateKeylessHint);
on(newPlaceButton, "click", () => {
  const input = createMultiPlaceRow();
  input.focus();
});
on(cancelLoader, "click", closeLoaderPage);
on(saveLoader, "click", saveLoaderItem);
on(gameSupportButton, "click", (event) => {
  event.stopPropagation();
  if (!gameSupportPanel) return;
  const willOpen = gameSupportPanel.hidden;
  setElementHidden(gameSupportPanel, !willOpen);
  gameSupportButton.setAttribute("aria-expanded", willOpen ? "true" : "false");
  refreshIcons();
});
on(supportDropdown, "click", (event) => event.stopPropagation());
on(closeAllLoader, "click", closeAllLoaderPage);
on(closeAllLoaderTop, "click", closeAllLoaderPage);
on(cancelCustomId, "click", closeCustomId);
on(saveCustomId, "click", saveCustomIdItem);
on(menuButton, "click", openSideMenu);
on(closeMenuButton, "click", closeSideMenu);
on(menuOverlay, "click", closeSideMenu);
on(getStartedButton, "click", () => {
  setActiveTab("project");
  window.scrollTo({ top: 0, behavior: "smooth" });
});
sideTabs.forEach((button) => {
  button.addEventListener("click", () => {
    setActiveTab(button.dataset.tab);
    closeSideMenu();
  });
});
document.addEventListener("click", () => {
  closeCardMenus();
  hideElement(gameSupportPanel);
  if (gameSupportButton) {
    gameSupportButton.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSideMenu();
});
window.addEventListener("load", refreshIcons);

[menuButton, getStartedButton, addButton].forEach((button) => {
  if (button) button.disabled = false;
});
closeSideMenu();
hideElement(buildPage);
hideElement(loaderPage);
hideElement(allLoaderPage);
hideElement(customIdPage);
hideElement(gameSupportPanel);
setupMagneticButton();
updateProjectTypeFields();
updateKeylessHint();
setActiveTab("home");
refreshIcons();
loadProjects();
