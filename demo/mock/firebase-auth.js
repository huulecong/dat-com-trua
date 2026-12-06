// Giả lập đăng nhập Google: chọn một người trong danh sách demo. Có nút 🧪 góc trên để đổi người / tạo lại dữ liệu.
import { DEMO_USERS } from "./store.js";

const KEY = "demo:user";
const auth = { currentUser: null };
const subs = new Set();
const toUser = u => u && ({ uid: u.uid, email: u.email, displayName: u.name, getIdToken: async () => "demo-token:" + u.uid });
function load() { const id = localStorage.getItem(KEY); return toUser(DEMO_USERS.find(u => u.uid === id)); }
function setUser(u) {
  if (u) localStorage.setItem(KEY, u.uid); else localStorage.removeItem(KEY);
  auth.currentUser = toUser(u);
  for (const fn of subs) setTimeout(() => fn(auth.currentUser), 0);
  badge();
}
auth.currentUser = load();

export function getAuth() { return auth; }
export class GoogleAuthProvider { setCustomParameters() {} }
export async function getRedirectResult() { return null; }
export function onAuthStateChanged(_a, fn) { subs.add(fn); setTimeout(() => fn(auth.currentUser), 50); return () => subs.delete(fn); }
export async function signOut() { setUser(null); }
export async function signInWithRedirect() { return signInWithPopup(); }
export function signInWithPopup() {
  return new Promise((resolve, reject) => {
    const wrap = document.createElement("div");
    wrap.className = "demo-pick";
    wrap.innerHTML = `<div class="demo-card"><h3>🧪 Chọn tài khoản demo</h3><p>Dữ liệu giả lập, không đụng Firebase thật.</p>
      ${DEMO_USERS.map(u => `<button data-uid="${u.uid}"><b>${u.name}</b><small>${u.email}${u.admin ? " · admin" : ""}${u.uid === "u_anh" ? " · đã làm khảo sát" : ""}</small></button>`).join("")}
      <button class="x" data-x>Huỷ</button></div>`;
    wrap.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b && e.target !== wrap) return;
      wrap.remove();
      const u = DEMO_USERS.find(x => x.uid === b?.dataset.uid);
      if (u) { setUser(u); resolve({ user: auth.currentUser }); }
      else reject(Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" }));
    });
    document.body.appendChild(wrap);
  });
}

// Nút demo + style
const css = document.createElement("style");
css.textContent = `.demo-pick{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:grid;place-items:center;padding:16px}
.demo-card{background:var(--card,#fff);color:var(--ink,#222);border-radius:18px;padding:18px;width:min(380px,100%);max-height:90vh;overflow:auto;display:grid;gap:8px}
.demo-card h3{margin:0}.demo-card p{margin:0 0 6px;color:var(--muted,#777);font-size:13px}
.demo-card button{text-align:left;border:1.5px solid var(--line2,#ddd);background:none;color:inherit;border-radius:12px;padding:10px 12px;display:grid}
.demo-card button small{color:var(--muted,#777)}.demo-card .x{text-align:center}
.demo-badge{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:9998;background:#7c3aed;color:#fff;border:0;border-radius:999px;padding:4px 12px;font:600 12px system-ui;box-shadow:0 4px 12px rgba(0,0,0,.2)}`;
document.head.appendChild(css);
function badge() {
  let b = document.querySelector(".demo-badge");
  if (!b) {
    b = document.createElement("button"); b.className = "demo-badge";
    b.onclick = () => {
      const act = prompt("DEMO\n1 = Đổi người dùng\n2 = Tạo lại dữ liệu seed\n(Huỷ để đóng)", "1");
      if (act === "1") signInWithPopup().then(() => location.reload()).catch(() => {});
      if (act === "2") location.href = location.pathname + "?reset=1";
    };
    (document.body ? Promise.resolve() : new Promise(r => addEventListener("DOMContentLoaded", r))).then(() => document.body.appendChild(b));
  }
  b.textContent = "🧪 DEMO" + (auth.currentUser ? " · " + auth.currentUser.displayName : "");
}
badge();
