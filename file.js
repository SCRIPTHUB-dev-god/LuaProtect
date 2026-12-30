const copyButton = document.getElementById("copyButton");
const output = document.getElementById("output");

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(output.textContent.trim());
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Failed";
  }
  setTimeout(() => {
    copyButton.textContent = "Copy";
  }, 1200);
});