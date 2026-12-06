// Chạy app ở chế độ DEMO trên máy (không cần Firebase, không đụng dữ liệu thật):
//   node demo/serve.mjs        → mở http://localhost:8765
// Firebase (auth, Firestore, messaging) và Worker được thay bằng bản giả lập trong trình duyệt (demo/mock/*),
// dữ liệu seed sinh ngẫu nhiên có định trước và lưu trong localStorage. Code app giữ nguyên.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +process.env.PORT || 8765;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
const IMPORT_MAP = `<script type="importmap">${JSON.stringify({ imports: {
  [FB + "firebase-app.js"]: "/demo/mock/firebase-app.js",
  [FB + "firebase-auth.js"]: "/demo/mock/firebase-auth.js",
  [FB + "firebase-firestore.js"]: "/demo/mock/firebase-firestore.js",
  [FB + "firebase-messaging.js"]: "/demo/mock/firebase-messaging.js",
  [FB + "firebase-app-check.js"]: "/demo/mock/firebase-app-check.js",
  "./config.js?v=9": "/demo/mock/config.js"
} })}</script>`;

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  // Không đăng ký service worker trong demo (để không lưu bản cũ)
  if (path === "/sw.js") { res.writeHead(404); return res.end(); }
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    let body = await readFile(file);
    if (path === "/index.html") {
      body = String(body)
        .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "") // CSP chặn import map inline: chỉ bỏ trong demo
        .replace('<script src="boot.js', IMPORT_MAP + '\n<script src="boot.js');
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404); res.end("not found");
  }
}).listen(PORT, () => console.log(`Demo: http://localhost:${PORT}  (thêm ?reset=1 để tạo lại dữ liệu seed)`));
