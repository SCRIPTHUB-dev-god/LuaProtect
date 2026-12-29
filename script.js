const DOMAIN = "https://luau-pro.vercel.app/";
const STORAGE_KEY = "luau-pro-projects";

const dashboardView = document.getElementById("dashboardView");
const projectView = document.getElementById("projectView");
const getStartedButton = document.getElementById("getStartedButton");
const backButton = document.getElementById("backButton");
const loaderName = document.getElementById("loaderName");
const mainContent = document.getElementById("mainContent");
const mainId = document.getElementById("mainId");
const stageId = document.getElementById("stageId");
const newButton = document.getElementById("newButton");
const publishButton = document.getElementById("publishButton");
const statusText = document.getElementById("statusText");
const publishedBox = document.getElementById("publishedBox");
const publishedName = document.getElementById("publishedName");
const publishedInfo = document.getElementById("publishedInfo");
const copyButton = document.getElementById("copyButton");
const projectList = document.getElementById("projectList");

let editingId = null;

function makeId(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 10);
}

function loadProjects() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
        return [];
    }
}

function saveProjects(projects) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

function resetForm() {
    editingId = null;
    loaderName.value = "";
    mainContent.value = "";
    mainId.value = makeId("main");
    stageId.value = makeId("stage1");
    statusText.textContent = "";
    publishedBox.classList.add("hidden");
}

function showPublished(project) {
    publishedName.textContent = project.name;
    publishedInfo.textContent =
        DOMAIN + "\n" +
        "loader: " + project.name + "\n" +
        "main.lua ID: " + project.mainId + "\n" +
        "stage1.lua ID: " + project.stageId + "\n" +
        "status: Published, bootstrap ready";
    publishedBox.classList.remove("hidden");
}

function renderProjects() {
    const projects = loadProjects();
    projectList.innerHTML = "";

    if (!projects.length) {
        projectList.innerHTML = '<p class="sub">Belum ada project.</p>';
        return;
    }

    projects.forEach((project) => {
        const item = document.createElement("div");
        item.className = "project";

        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = project.name;
        const meta = document.createElement("small");
        meta.textContent = project.mainId + " / " + project.stageId;
        info.append(title, meta);

        const actions = document.createElement("div");
        actions.className = "actions";

        const openButton = document.createElement("button");
        openButton.className = "ghost";
        openButton.type = "button";
        openButton.textContent = "Open";
        openButton.addEventListener("click", () => {
            editingId = project.id;
            loaderName.value = project.name;
            mainContent.value = project.mainContent;
            mainId.value = project.mainId;
            stageId.value = project.stageId;
            showPublished(project);
            statusText.textContent = "Project dibuka.";
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "ghost";
        deleteButton.type = "button";
        deleteButton.textContent = "Hapus";
        deleteButton.addEventListener("click", () => {
            saveProjects(loadProjects().filter((item) => item.id !== project.id));
            renderProjects();
            statusText.textContent = "Project dihapus.";
        });

        actions.append(openButton, deleteButton);
        item.append(info, actions);
        projectList.appendChild(item);
    });
}

getStartedButton.addEventListener("click", () => {
    dashboardView.classList.add("hidden");
    projectView.classList.remove("hidden");
    renderProjects();
});

backButton.addEventListener("click", () => {
    projectView.classList.add("hidden");
    dashboardView.classList.remove("hidden");
});

newButton.addEventListener("click", resetForm);

publishButton.addEventListener("click", () => {
    const name = loaderName.value.trim();
    const content = mainContent.value.trim();

    if (!name || !content) {
        statusText.textContent = "Nama loader dan isi main.lua isi dulu ya.";
        return;
    }

    const project = {
        id: editingId || makeId("project"),
        name,
        mainContent: content,
        mainId: mainId.value,
        stageId: stageId.value,
        domain: DOMAIN,
        publishedAt: new Date().toISOString()
    };

    const projects = loadProjects();
    const index = projects.findIndex((item) => item.id === project.id);
    if (index >= 0) {
        projects[index] = project;
    } else {
        projects.unshift(project);
    }

    editingId = project.id;
    saveProjects(projects);
    renderProjects();
    showPublished(project);
    statusText.textContent = "Published. Loader web siap dipakai.";
});

copyButton.addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(publishedInfo.textContent);
        copyButton.textContent = "Copied";
    } catch {
        copyButton.textContent = "Gagal";
    }
    setTimeout(() => {
        copyButton.textContent = "Copy";
    }, 1200);
});

resetForm();
renderProjects();
