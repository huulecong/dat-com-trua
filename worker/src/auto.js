/* Logic tự đặt món — thuần, không đọc/ghi Firestore, nên dùng chung cho:
 *   - Worker thật (src/index.js lo phần đọc/ghi Firestore + gửi thông báo)
 *   - Bài test (test/auto.test.mjs, chạy `npm test` trong worker/)
 *   - Bản demo trên máy (demo/mock/config.js giả lập /notify bằng chính các hàm này)
 * Sửa luật chọn món ở ĐÂY, không chép sang chỗ khác.
 */

// Từ khoá theo câu trả lời khảo sát (tên món đã qua normName: chữ thường, cách nhau đúng 1 dấu cách, có dấu cách 2 đầu)
const PORK = "heo | lợn | sườn | ba chỉ | ba rọi | xá xíu | chả | giò | nem | lạp xưởng | thịt kho | thịt luộc | thịt rang | thịt quay | thịt nướng | thịt bằm | thịt băm";
const SEAFOOD = "tôm | mực | hải sản | cua | ghẹ | nghêu | sò | ốc | hến | bạch tuộc";
const OFFAL = "lòng | gan | dồi | tim | cật | bao tử";
const re = s => new RegExp(` (?:${s.replace(/ \| /g, "|")}) `);
export const KW = {
  "Gà": re("gà | vịt"), "Heo / sườn": re(PORK), "Bò": re("bò | bê"), "Cá": re("cá"),
  "Tôm, mực, hải sản": re(SEAFOOD), "Trứng": re("trứng"), "Đậu hũ, rau, món chay": re("đậu | rau | chay | nấm | salad"),
  "Bún / phở / mì": re("bún | phở | mì | miến | hủ tiếu | nui | bánh canh"), "Món kho đậm đà": re("kho | rim | ram"), "Món xào": re("xào"),
  "Canh, món thanh đạm": re("canh | luộc | hấp"), "Món chiên giòn": re("chiên | rán | giòn | quay"),
  // Không ăn được / dị ứng: thà bỏ nhầm món còn hơn đặt nhầm
  "Heo": re(PORK), "Hải sản": re(SEAFOOD), "Đậu phộng": re("đậu phộng | lạc"), "Nội tạng": re(OFFAL),
  "Ăn chay": re(`gà | vịt | ngan | ${PORK} | bò | bê | dê | cừu | cá | ${SEAFOOD} | thịt | xúc xích | pate | trứng | ${OFFAL} | ếch | lươn | chim | cút`),
  "cay": re("cay | ớt | sa tế | xả ớt | sả ớt")
};
// Món thêm / đồ uống: không tự đặt thay cho suất chính
export const EXTRA = / thêm | trà | nước ngọt | nước suối | cà phê | cafe | sinh tố | chè | sữa | coca | pepsi | bia /;
// Đúng 1 dấu cách giữa các chữ: từ khoá nhiều chữ ("đậu phộng", "hải sản") mới khớp được
export const normName = n => " " + String(n || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ") + " ";

/* Chọn món cho một người theo khảo sát. Bỏ hẳn: món đắt hơn giá tối đa, món thêm / đồ uống, món dính thứ không ăn được,
   món cay khi không ăn cay. Còn lại chấm điểm; cùng điểm thì đổi ngẫu nhiên cho đỡ ngán (rnd truyền vào để test cố định). */
export function autoPick(items, p, rnd = Math.random) {
  const count = Math.min(3, Math.max(1, Math.round(+p.autoCount || 1)));
  const max = Math.max(0, Math.round(+p.autoMax || 0));
  const likes = Array.isArray(p.likes) ? p.likes : [], avoid = Array.isArray(p.avoid) ? p.avoid : [];
  const scored = [];
  for (const it of items) {
    const s = normName(it.name), price = Math.round(+it.price || 0);
    if (!price || (max && price > max) || EXTRA.test(s)) continue;
    if (avoid.some(a => KW[a]?.test(s))) continue;
    if (p.spicy === "Không ăn cay" && KW.cay.test(s)) continue;
    let score = 0;
    for (const l of likes) if (KW[l]?.test(s)) score += 2;
    if (p.budget && price > p.budget) score -= 3;
    if (/Healthy|nhẹ/.test(p.goal || "")) { if (/ luộc | hấp | canh | rau | salad | áp chảo /.test(s)) score += 1; if (KW["Món chiên giòn"].test(s)) score -= 1; }
    if (/đạm/.test(p.goal || "") && / gà | bò | cá | trứng | ức /.test(s)) score += 1;
    if (p.spicy === "Càng cay càng tốt" && KW.cay.test(s)) score += 1;
    scored.push({ it, score: score + rnd() * 0.5 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, count).map(x => x.it);
}

// Menu còn nhận đơn và có món thì mới tự đặt. Trả { skipped } hoặc { items, mark } (mark = postedAt của menu).
export function autoGate(menu, close, now) {
  if (!menu) return { skipped: "Chưa có menu" };
  if (menu.status === "closed" || (menu.status !== "open" && close <= now)) return { skipped: "Đã chốt đơn" };
  const items = (Array.isArray(menu.items) ? menu.items : []).filter(i => typeof i?.id === "string" && i.name).slice(0, 40);
  if (!items.length) return { skipped: "Chưa có menu" };
  return { items, mark: String(menu.postedAt || "") };
}
/* Sổ sent/auto-{ngày}: mỗi menu chỉ tự đặt một lần. Trả lý do bỏ qua, hoặc null = được đặt.
   Người gọi luôn ghi lại sổ với mark mới SAU khi kiểm tra (kể cả khi bỏ qua) để không đặt trùng. */
export function autoLogCheck(log, mark) {
  if (log && log.postedAt === mark) return "Đã tự đặt cho menu này";
  if (log) return "Chỉ tự đặt khi có menu mới"; // admin sửa / thêm món vào menu cùng ngày: không đặt lại
  return null;
}
/* Lên danh sách đơn tự đặt. people = [{ uid, p (prefs), name }]; ordered = Set uid đã có đơn ngày đó (không bao giờ đè).
   Người không có món nào hợp thì không đặt. Ghi thật vẫn phải kèm điều kiện "đơn chưa tồn tại" (đề phòng vừa tự đặt xong). */
export function autoPlan(items, people, ordered, rnd = Math.random) {
  const out = [];
  for (const { uid, p, name } of people) {
    if (!p?.autoOn || ordered.has(uid)) continue;
    const pick = autoPick(items, p, rnd);
    if (!pick.length) continue;
    const lines = pick.map(i => ({ id: i.id, name: clip(i.name, 120), price: Math.round(+i.price || 0), qty: 1 }));
    out.push({ uid, name: clip(name || "Bạn", 100), lines, total: lines.reduce((a, i) => a + i.price, 0) });
  }
  return out;
}
// Nội dung đơn ghi vào days/{ngày}/orders/{uid}
export const autoOrderDoc = (o, now) => ({ name: o.name, uid: o.uid, items: o.lines, note: "", total: o.total, at: now, paidClaim: false, paid: false, auto: true });

export const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
