// Cấu hình demo + Worker giả lập (chặn fetch tới PUSH_WORKER_URL, trả lời ngay trong trình duyệt).
// /suggest ở đây chấm điểm theo luật đơn giản để xem giao diện; bản thật do Gemini chọn và viết lý do.
import { store } from "./store.js";

export const firebaseConfig = { apiKey: "demo", projectId: "demo" };
export const ALLOWED_DOMAIN = "";
export const APP_CHECK_SITE_KEY = "";
export const VAPID_KEY = "";
export const PUSH_WORKER_URL = "https://demo-worker.invalid";

const RULES = [
  ["Gà", / gà | vịt /], ["Heo / sườn", / heo | sườn | ba chỉ | thịt | xá xíu | chả /], ["Bò", / bò /], ["Cá", / cá /],
  ["Tôm, mực, hải sản", / tôm | mực | cua /], ["Trứng", / trứng /], ["Đậu hũ, rau, món chay", / đậu | rau | chay | nấm /],
  ["Bún / phở / mì", / bún | phở | mì /], ["Món kho đậm đà", / kho | rim /], ["Món xào", / xào /], ["Canh, món thanh đạm", / canh | luộc | hấp /], ["Món chiên giòn", / chiên | giòn | quay /]
];
const AVOID = { "Bò": / bò /, "Heo": / heo | sườn | ba chỉ | xá xíu | chả /, "Hải sản": / tôm | mực | cua /, "Cá": / cá /, "Trứng": / trứng /, "Ăn chay": / gà | heo | sườn | bò | cá | tôm | mực | thịt | chả | trứng /, "Nội tạng": / lòng | gan /, "Đậu phộng": / đậu phộng /, "Hành, ngò": / hành / };
const nn = s => " " + String(s).toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "  ") + " ";
const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };

function suggest(uid) {
  const prefs = store.get(`prefs/${uid}`);
  if (!prefs) return [400, { error: "Bạn chưa làm khảo sát khẩu vị" }];
  const day = store.get("config/current")?.day, menu = store.get(`menus/${day}`);
  if (!menu?.items?.length) return [400, { error: "Chưa có menu để gợi ý" }];
  const recent = new Set();
  for (let k = 1; k <= 7; k++) for (const i of store.get(`days/${addDays(day, -k)}/orders/${uid}`)?.items || []) recent.add(i.name);
  const picks = [], avoid = [];
  for (const it of menu.items) {
    const s = nn(it.name);
    const bad = (prefs.avoid || []).find(a => AVOID[a]?.test(s)) || (prefs.spicy === "Không ăn cay" && / cay | ớt | sa tế /.test(s) ? "Đồ cay" : "");
    if (bad) { avoid.push({ id: it.id, reason: `có ${bad.toLowerCase()}` }); continue; }
    const hit = RULES.filter(([l, re]) => (prefs.likes || []).includes(l) && re.test(s)).map(([l]) => l.toLowerCase());
    let score = hit.length * 2;
    if (prefs.budget && it.price > prefs.budget) score -= 3;
    if (/Healthy|nhẹ/.test(prefs.goal || "") && / luộc | hấp | canh | rau /.test(s)) score += 1;
    if (/mới/.test(prefs.variety || "") && recent.has(it.name)) score -= 2;
    if (score > 0) picks.push({ id: it.id, score, reason: `${hit.length ? `Đúng món bạn thích (${hit.join(", ")})` : "Hợp mục tiêu bữa trưa"}${prefs.budget && it.price <= prefs.budget ? ", vừa ngân sách" : ""}${recent.has(it.name) ? ", tuần này bạn đã ăn rồi" : ""}` });
  }
  picks.sort((a, b) => b.score - a.score);
  return [200, { picks: picks.slice(0, 3).map(({ id, reason }) => ({ id, reason })), avoid, tip: "Demo: gợi ý giả lập trên máy. Bản thật do Gemini chọn và viết lý do 🍱", day }];
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (!url.startsWith(PUSH_WORKER_URL)) return realFetch(input, init);
  const path = new URL(url).pathname, uid = localStorage.getItem("demo:user");
  await new Promise(r => setTimeout(r, path === "/suggest" ? 1200 : 400));
  const [status, body] = path === "/suggest" ? suggest(uid)
    : path === "/test" ? [200, { queued: 1 }]
    : path === "/scan-menu" ? [500, { error: "Demo không quét ảnh bằng Gemini" }]
    : [200, { ok: 0, total: 0, skipped: "Demo: không gửi thông báo thật" }];
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
};
