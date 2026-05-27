const form = document.querySelector("#uploadForm");
const searchInput = document.querySelector("#searchInput");
const fileInput = document.querySelector("#fileInput");
const fileLabel = document.querySelector("#fileLabel");
const statusEl = document.querySelector("#status");
const fileList = document.querySelector("#fileList");
const summary = document.querySelector("#summary");
const refreshButton = document.querySelector("#refreshButton");
const template = document.querySelector("#fileCardTemplate");

let searchTimer;

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function fileInitial(record) {
  const ext = record.originalName.split(".").pop();
  return ext && ext !== record.originalName ? ext.slice(0, 4).toUpperCase() : "FILE";
}

async function loadFiles() {
  const query = searchInput.value.trim();
  const response = await fetch(`/api/files?q=${encodeURIComponent(query)}`);
  const files = await response.json();

  fileList.innerHTML = "";
  summary.textContent = `${files.length} ${files.length === 1 ? "file" : "files"}${query ? " found" : " stored"}`;

  if (!files.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = query ? "No matching files found." : "No files stored yet.";
    fileList.append(empty);
    return;
  }

  for (const record of files) {
    const node = template.content.cloneNode(true);
    const card = node.querySelector(".file-card");
    const icon = node.querySelector(".file-icon");
    const title = node.querySelector("h3");
    const meta = node.querySelector(".meta");
    const notes = node.querySelector(".notes");
    const tags = node.querySelector(".tags");
    const download = node.querySelector(".download");
    const remove = node.querySelector(".danger");

    icon.textContent = fileInitial(record);
    title.textContent = record.title || record.originalName;
    meta.textContent = `${record.originalName} · ${formatBytes(record.size)} · ${formatDate(record.createdAt)}`;
    notes.textContent = record.notes || "";
    tags.textContent = record.tags ? `# ${record.tags}` : "";
    download.href = `/api/files/${record.id}/download`;
    download.setAttribute("download", record.originalName);
    remove.addEventListener("click", async () => {
      const confirmed = confirm(`Delete "${record.originalName}" from File Vault?`);
      if (!confirmed) return;

      await fetch(`/api/files/${record.id}`, { method: "DELETE" });
      await loadFiles();
    });

    card.dataset.id = record.id;
    fileList.append(node);
  }
}

fileInput.addEventListener("change", () => {
  fileLabel.textContent = fileInput.files[0]?.name || "Choose a PDF, image, document, or any file";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusEl.textContent = "Storing file...";

  try {
    const response = await fetch("/api/files", {
      method: "POST",
      body: new FormData(form)
    });

    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Upload failed.");

    form.reset();
    fileLabel.textContent = "Choose a PDF, image, document, or any file";
    statusEl.textContent = "File stored.";
    await loadFiles();
  } catch (error) {
    statusEl.textContent = error.message;
  }
});

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadFiles, 180);
});

refreshButton.addEventListener("click", loadFiles);

loadFiles();
