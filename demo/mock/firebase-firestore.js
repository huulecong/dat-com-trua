// Giả lập Firestore (chỉ phần app.js dùng) trên kho dữ liệu demo. Không kiểm tra firestore.rules.
import { store } from "./store.js";

const META = { fromCache: false, hasPendingWrites: false };
const join = segs => segs.flatMap(s => String(s).split("/")).filter(Boolean);
function refOf(path) {
  const segs = path.split("/");
  const parentCol = segs.slice(0, -1).join("/");
  const parentDoc = segs.slice(0, -2).join("/");
  return { type: "doc", id: segs.at(-1), path, parent: { id: segs.at(-2), path: parentCol, parent: parentDoc ? { id: segs.at(-3), path: parentDoc } : null } };
}
function docSnap(path) {
  const v = store.get(path);
  return { id: path.split("/").at(-1), ref: refOf(path), exists: () => v !== undefined, data: () => (v === undefined ? undefined : structuredClone(v)), metadata: META };
}

const DEL = "__demo_deleteField__";
export function deleteField() { return DEL; }
const merge = (old, v) => { const o = { ...(old || {}), ...v }; for (const k of Object.keys(o)) if (o[k] === DEL) delete o[k]; return o; };
export function initializeFirestore() { return { type: "firestore" }; }
export function getFirestore() { return { type: "firestore" }; }
export function memoryLocalCache() { return {}; }
export function doc(_fs, ...segs) { return refOf(join(segs).join("/")); }
export function collection(_fs, ...segs) { return { type: "col", path: join(segs).join("/") }; }
export function collectionGroup(_fs, id) { return { type: "group", id }; }
export function where(field, op, value) { return { field, op, value }; }
export function orderBy() { return { order: true }; }
export function limit() { return { limit: true }; }
export function query(base, ...cs) { return { ...base, filters: [...(base.filters || []), ...cs.filter(c => c.field)] }; }

const OPS = { "==": (a, b) => a === b, "!=": (a, b) => a !== b, ">=": (a, b) => a >= b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, "<": (a, b) => a < b };
function runQuery(q) {
  const paths = store.paths().filter(p => {
    const segs = p.split("/");
    if (q.type === "col") return segs.length === q.path.split("/").length + 1 && p.startsWith(q.path + "/");
    return segs.length % 2 === 0 && segs.at(-2) === q.id;
  }).sort();
  const docs = paths.map(docSnap).filter(d => (q.filters || []).every(f => OPS[f.op]?.(d.data()?.[f.field], f.value)));
  return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn), metadata: META };
}
const delay = v => new Promise(r => setTimeout(() => r(v), 60 + Math.random() * 120));

// Đếm lượt đọc như Firestore tính tiền (doc không tồn tại / truy vấn rỗng vẫn tính 1) để ước lượng quota
window.__demoReads = 0;
const count = n => { window.__demoReads += Math.max(1, n); };
export async function getDoc(ref) { count(1); return delay(docSnap(ref.path)); }
export async function getDocs(q) { const r = runQuery(q); count(r.size); return delay(r); }
export async function setDoc(ref, v, opt) { store.set(ref.path, opt?.merge ? merge(store.get(ref.path), v) : v); }
export async function updateDoc(ref, v) {
  if (!store.has(ref.path)) throw Object.assign(new Error("No document to update"), { code: "not-found" });
  store.set(ref.path, merge(store.get(ref.path), v));
}
export async function deleteDoc(ref) { store.del(ref.path); }
export function writeBatch() {
  const ops = [];
  const b = {
    set(ref, v, opt) { ops.push(d => { d[ref.path] = structuredClone(opt?.merge ? merge(d[ref.path], v) : v); }); return b; },
    update(ref, v) { ops.push(d => { d[ref.path] = merge(d[ref.path], structuredClone(v)); }); return b; },
    delete(ref) { ops.push(d => { delete d[ref.path]; }); return b; },
    async commit() { store.apply(d => ops.forEach(op => op(d))); }
  };
  return b;
}
// Chỉ gọi lại khi kết quả thực sự đổi (giống Firestore)
export function onSnapshot(ref, next, _err) {
  let last = null;
  const fire = () => {
    const snap = ref.type === "doc" ? docSnap(ref.path) : runQuery(ref);
    const sig = ref.type === "doc" ? JSON.stringify(snap.data() ?? null) : JSON.stringify(snap.docs.map(d => [d.ref.path, d.data()]));
    if (sig === last) return; last = sig;
    count(ref.type === "doc" ? 1 : snap.size);
    try { next(snap); } catch (e) { console.error(e); }
  };
  setTimeout(fire, 80);
  return store.listen(fire);
}
