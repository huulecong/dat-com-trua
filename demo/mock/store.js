// Kho dữ liệu demo: { "đường/dẫn/doc": {...} } lưu trong localStorage. ?reset=1 để seed lại.
import { seed } from "./seed.js";

const KEY = "demo:store:v1";
export const DEMO_USERS = [
  { uid: "u_admin", name: "Quản Lý BonBon", email: "admin@bonbon.demo", admin: true },
  { uid: "u_anh", name: "Nguyễn Minh Anh", email: "minhanh@bonbon.demo" },
  { uid: "u_bao", name: "Trần Quốc Bảo", email: "bao@bonbon.demo" },
  { uid: "u_ha", name: "Lê Thu Hà", email: "thuha@bonbon.demo" },
  { uid: "u_long", name: "Phạm Đức Long", email: "duclong@bonbon.demo" },
  { uid: "u_tram", name: "Võ Ngọc Trâm", email: "ngoctram@bonbon.demo" },
  { uid: "u_linh", name: "Đặng Khánh Linh", email: "khanhlinh@bonbon.demo" },
  { uid: "u_huy", name: "Hoàng Gia Huy", email: "giahuy@bonbon.demo" }
];

if (new URLSearchParams(location.search).has("reset")) {
  localStorage.removeItem(KEY);
  for (const k of Object.keys(localStorage)) if (/^(cache:|sugg:|survHide:|seen:|adm:|activeDay|demo:user)/.test(k)) localStorage.removeItem(k);
  history.replaceState(null, "", location.pathname);
}
let data;
try { data = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { data = null; }
if (!data) { data = seed(DEMO_USERS); save(); }

function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn("demo store:", e); } }
const listeners = new Set();
let queued = false;
function notify() {
  if (queued) return; queued = true;
  setTimeout(() => { queued = false; for (const l of [...listeners]) l(); }, 0);
}
export const store = {
  get: p => (p in data ? structuredClone(data[p]) : undefined),
  has: p => p in data,
  set(p, v) { data[p] = structuredClone(v); save(); notify(); },
  del(p) { delete data[p]; save(); notify(); },
  paths: () => Object.keys(data),
  listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  // ghi nhiều doc một lần (batch)
  apply(fn) { fn(data); save(); notify(); }
};
