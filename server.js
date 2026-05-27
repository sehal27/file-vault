const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3777;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const STORAGE_DIR = path.join(ROOT, "storage");
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "files.json");

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

if (!fs.existsSync(DB_PATH)) {
  fs.writeFileSync(DB_PATH, "[]\n");
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf"
};

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch {
    return [];
  }
}

function writeDb(records) {
  fs.writeFileSync(DB_PATH, JSON.stringify(records, null, 2));
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function safeStoredName(id, originalName) {
  const ext = path.extname(originalName).slice(0, 20);
  return `${id}${ext}`;
}

function sanitizeDownloadName(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_");
}

function collectRequest(req, limitBytes = 300 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error("File is too large. Maximum upload size is 300 MB."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseContentDisposition(value) {
  const result = {};
  for (const part of value.split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawValue.length) continue;
    result[rawKey.toLowerCase()] = rawValue.join("=").trim().replace(/^"|"$/g, "");
  }
  return result;
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) throw new Error("Missing form boundary.");

  const boundary = Buffer.from(`--${match[1] || match[2]}`);
  const parts = {};
  let cursor = buffer.indexOf(boundary);

  while (cursor !== -1) {
    cursor += boundary.length;
    if (buffer[cursor] === 45 && buffer[cursor + 1] === 45) break;
    if (buffer[cursor] === 13 && buffer[cursor + 1] === 10) cursor += 2;

    const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), cursor);
    if (headerEnd === -1) break;

    const rawHeaders = buffer.slice(cursor, headerEnd).toString("utf8");
    const headers = Object.fromEntries(
      rawHeaders.split("\r\n").map((line) => {
        const index = line.indexOf(":");
        return [line.slice(0, index).toLowerCase(), line.slice(index + 1).trim()];
      })
    );

    const bodyStart = headerEnd + 4;
    const nextBoundary = buffer.indexOf(boundary, bodyStart);
    if (nextBoundary === -1) break;

    let bodyEnd = nextBoundary;
    if (buffer[bodyEnd - 2] === 13 && buffer[bodyEnd - 1] === 10) bodyEnd -= 2;

    const disposition = parseContentDisposition(headers["content-disposition"] || "");
    const name = disposition.name;
    if (name) {
      parts[name] = {
        filename: disposition.filename,
        contentType: headers["content-type"] || "application/octet-stream",
        data: buffer.slice(bodyStart, bodyEnd)
      };
    }

    cursor = nextBoundary;
  }

  return parts;
}

function searchRecords(records, query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return records;

  return records.filter((record) => {
    const haystack = [
      record.originalName,
      record.title,
      record.tags,
      record.notes,
      record.type
    ].join(" ").toLowerCase();
    return haystack.includes(normalized);
  });
}

async function handleUpload(req, res) {
  try {
    const body = await collectRequest(req);
    const parts = parseMultipart(body, req.headers["content-type"]);
    const file = parts.file;

    if (!file || !file.filename || file.data.length === 0) {
      sendError(res, 400, "Choose a file to upload.");
      return;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const originalName = path.basename(file.filename);
    const storedName = safeStoredName(id, originalName);
    const record = {
      id,
      originalName,
      storedName,
      title: (parts.title?.data.toString("utf8") || originalName).trim() || originalName,
      tags: (parts.tags?.data.toString("utf8") || "").trim(),
      notes: (parts.notes?.data.toString("utf8") || "").trim(),
      type: file.contentType,
      size: file.data.length,
      createdAt: now
    };

    fs.writeFileSync(path.join(STORAGE_DIR, storedName), file.data);
    const records = readDb();
    records.unshift(record);
    writeDb(records);
    sendJson(res, 201, record);
  } catch (error) {
    sendError(res, 400, error.message || "Upload failed.");
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const resolved = path.normalize(path.join(PUBLIC_DIR, requestedPath));

  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(resolved).toLowerCase()] || "application/octet-stream"
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/api/files") {
    const records = searchRecords(readDb(), url.searchParams.get("q") || "");
    sendJson(res, 200, records);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/files") {
    await handleUpload(req, res);
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/files/") && url.pathname.endsWith("/download")) {
    const id = url.pathname.split("/")[3];
    const record = readDb().find((item) => item.id === id);
    if (!record) {
      sendError(res, 404, "File not found.");
      return;
    }

    const filePath = path.join(STORAGE_DIR, record.storedName);
    if (!fs.existsSync(filePath)) {
      sendError(res, 404, "Stored file is missing.");
      return;
    }

    res.writeHead(200, {
      "Content-Type": record.type || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${sanitizeDownloadName(record.originalName)}"`
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/files/")) {
    const id = url.pathname.split("/")[3];
    const records = readDb();
    const record = records.find((item) => item.id === id);
    if (!record) {
      sendError(res, 404, "File not found.");
      return;
    }

    const nextRecords = records.filter((item) => item.id !== id);
    const filePath = path.join(STORAGE_DIR, record.storedName);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    writeDb(nextRecords);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  sendError(res, 405, "Method not allowed.");
});

server.listen(PORT, () => {
  console.log(`File Vault is running at http://localhost:${PORT}`);
  console.log(`Stored files: ${STORAGE_DIR}`);
});
