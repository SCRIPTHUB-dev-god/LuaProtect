const hamburger = document.getElementById("hamburger");
const sidebar = document.getElementById("sidebar");
const navItems = document.querySelectorAll(".nav-item");
const panels = document.querySelectorAll(".tab-panel");
const inputCode = document.getElementById("inputCode");
const outputCode = document.getElementById("outputCode");
const protectBtn = document.getElementById("protectBtn");
const clearBtn = document.getElementById("clearBtn");
const copyBtn = document.getElementById("copyBtn");
const sidebarOverlay = document.getElementById("sidebarOverlay");

function refreshIcons() {
  if (window.lucide) {
    lucide.createIcons();
  }
}

function toggleSidebar() {
  sidebar.classList.toggle("open");

  if (sidebarOverlay) {
    sidebarOverlay.classList.toggle("open");
  }

  refreshIcons();
}

if (sidebarOverlay) {
  sidebarOverlay.addEventListener("click", toggleSidebar);
}

function showTab(tabName) {
  document.querySelectorAll(".nav-item").forEach(function (item) {
    item.classList.remove("active");
  });

  document.querySelectorAll(".tab-panel").forEach(function (panel) {
    panel.classList.remove("active");
  });

  navItems.forEach(function (item) {
    item.classList.toggle("active", item.dataset.tab === tabName);
  });

  panels.forEach(function (panel) {
    panel.classList.toggle("active", panel.id === tabName);
  });

  sidebar.classList.remove("open");

  if (sidebarOverlay) {
    sidebarOverlay.classList.remove("open");
  }

  refreshIcons();
}

function clearAll() {
  inputCode.value = "";
  outputCode.textContent = "Waiting for input stream...";
  inputCode.focus();
}

function copyOutput() {
  const text = outputCode.textContent || "";
  const area = document.createElement("textarea");

  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";

  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);

  copyBtn.textContent = "Copied to Clipboard";

  setTimeout(function () {
    copyBtn.textContent = "Copy Protected Output";
  }, 1200);
}

if (hamburger) {
  hamburger.addEventListener("click", toggleSidebar);
}

navItems.forEach(function (item) {
  item.addEventListener("click", function () {
    showTab(item.dataset.tab);
  });
});

if (clearBtn) {
  clearBtn.addEventListener("click", clearAll);
}

if (copyBtn) {
  copyBtn.addEventListener("click", copyOutput);
}

document.addEventListener("DOMContentLoaded", function () {
  refreshIcons();
});

refreshIcons();