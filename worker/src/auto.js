/* Logic tự đặt món — thuần, không đọc/ghi Firestore, nên dùng chung cho:
 *   - Worker thật (src/index.js lo phần đọc/ghi Firestore + gửi thông báo)
 *   - Bài test (test/auto.test.mjs, chạy `npm test` trong worker/)
 *   - Bản demo trên máy (demo/mock/config.js giả lập /notify bằng chính các hàm này)
 * Sửa luật chọn món ở ĐÂY, không chép sang chỗ khác.
 */

// Từ khoá theo câu trả lời khảo sát (tên món đã qua normName: chữ thường, cách nhau đúng 1 dấu cách, có dấu cách 2 đầu)
const PORK = "heo | lợn | sườn | ba chỉ | ba rọi | xá xíu | chả | giò | nem | lạp xưởng | thịt(?! (?:bò|bê|gà|vịt|ngan|dê|cừu|trâu|ếch|cá|chó|thỏ|chim|ngỗng) )"; // "thịt" trơn (thịt kho, thịt cuộn…) = heo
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

/* Đếm món được đặt nhiều gần đây (cả văn phòng) = món "ngon". orders = mảng đơn (mỗi đơn có items[{name, qty}]).
   Trả { tên đã normName: số suất }. Bỏ món thêm / đồ uống và đơn tự đặt (chỉ tính món người thật chọn). */
export function popularity(orders) {
  const pop = {};
  for (const o of orders || []) if (!o?.auto) for (const i of Array.isArray(o?.items) ? o.items : []) {
    const s = normName(i?.name);
    if (s.trim() && !EXTRA.test(s)) pop[s] = (pop[s] || 0) + Math.max(1, Math.round(+i.qty || 1));
  }
  return pop;
}

/* Chọn món cho một người theo khảo sát.
   Bỏ hẳn: món 0đ, món đắt hơn giá tối đa (autoMax), món thêm / đồ uống, món dính thứ không ăn được, món cay khi không ăn cay.
   Còn lại xếp theo tổng điểm, thứ tự ưu tiên:
     1. Phù hợp (khảo sát): khớp món thích +2 (khớp từ 2 loại trở lên +3, không cộng dồn để món phụ nhiều từ khoá
        như "trứng chiên thịt bằm" không lấn món chính), đúng mục tiêu / độ cay +1
     2. Ngon: được cả văn phòng tự chọn nhiều (gần đây + hôm nay), 0..+2 (pop = popularity(); không có dữ liệu thì 0)
     3. Giá cao, sát "giá quy ước" (autoMax, chưa đặt thì ngân sách khảo sát, không có thì món đắt nhất menu):
        0..+3 theo giá / giá quy ước. Món rẻ bằng hoặc hơn nửa món đắt nhất menu coi là món phụ (trứng thêm, chả 3 cái…): -2.
        Vượt ngân sách khảo sát (khi không có autoMax) thì -3.
   Cùng điểm thì lệch ngẫu nhiên rất nhỏ cho đỡ ngán (rnd truyền vào để test cố định). */
export function autoPick(items, p, rnd = Math.random, pop = {}) {
  const count = Math.min(3, Math.max(1, Math.round(+p.autoCount || 1)));
  return autoScore(items, p, rnd, pop).filter(x => !x.out).sort((a, b) => b.score - a.score).slice(0, count).map(x => x.it);
}
// Chấm điểm từng món (autoPick dùng; script / debug dùng để giải thích vì sao chọn món đó). out = lý do bị loại.
export function autoScore(items, p, rnd = Math.random, pop = {}) {
  const max = Math.max(0, Math.round(+p.autoMax || 0));
  const budget = Math.max(0, Math.round(+p.budget || 0));
  const likes = Array.isArray(p.likes) ? p.likes : [], avoid = Array.isArray(p.avoid) ? p.avoid : [];
  const all = items.map(it => {
    const s = normName(it.name), price = Math.round(+it.price || 0);
    const bad = avoid.find(a => KW[a]?.test(s));
    const out = !price ? "giá 0đ" : max && price > max ? `đắt hơn ${max}đ` : EXTRA.test(s) ? "món thêm / đồ uống"
      : bad ? `không ăn: ${bad}` : p.spicy === "Không ăn cay" && KW.cay.test(s) ? "cay" : "";
    return { it, s, price, out };
  });
  const ok = all.filter(x => !x.out);
  const top = Math.max(0, ...ok.map(x => x.price)), target = max || budget || top;
  const topPop = Math.max(0, ...ok.map(x => pop[x.s] || 0));
  return all.map(x => {
    if (x.out) return { it: x.it, out: x.out };
    const { it, s, price } = x;
    const liked = likes.filter(l => KW[l]?.test(s)).length;
    let fit = liked >= 2 ? 3 : liked ? 2 : 0;
    if (/Healthy|nhẹ/.test(p.goal || "")) { if (/ luộc | hấp | canh | rau | salad | áp chảo /.test(s)) fit += 1; if (KW["Món chiên giòn"].test(s)) fit -= 1; }
    if (/đạm/.test(p.goal || "") && / gà | bò | cá | trứng | ức /.test(s)) fit += 1;
    if (p.spicy === "Càng cay càng tốt" && KW.cay.test(s)) fit += 1;
    if (/no|năng lượng/.test(p.goal || "") && / cơm | bún | phở | mì | miến | hủ tiếu | xôi | gà | bò | sườn | thịt | cá /.test(s)) fit += 1;
    const tasty = topPop ? 2 * (pop[s] || 0) / topPop : 0;
    const cost = (price > target ? -3 : target ? 3 * price / target : 0) // > target chỉ xảy ra khi vượt ngân sách khảo sát
      - (price * 2 <= top ? 2 : 0); // món phụ (20k khi món đắt nhất 40k cũng là món phụ)
    return { it, fit, tasty, cost, score: fit + tasty + cost + rnd() * 0.05 };
  });
}

// Menu còn nhận đơn và có món thì mới tự đặt. Trả { skipped } hoặc { items, mark } (mark = postedAt của menu).
export function autoGate(menu, close, now) {
  if (!menu) return { skipped: "Chưa có menu" };
  if (menu.status === "closed" || (menu.status !== "open" && close <= now)) return { skipped: "Đã chốt đơn" };
  const items = (Array.isArray(menu.items) ? menu.items : []).filter(i => typeof i?.id === "string" && i.name).slice(0, 40);
  if (!items.length) return { skipped: "Chưa có menu" };
  return { items, mark: String(menu.postedAt || "") };
}
/* Sổ sent/auto-{ngày} = { postedAt, uids }: mỗi lần admin đăng / sửa / đăng lại menu (postedAt đổi) thì chạy tự đặt một lần.
   Trả lý do bỏ qua, hoặc null = được chạy. uids = người đã được tự đặt trong ngày: không đặt lại cho họ
   (họ có thể đã cố ý huỷ đơn tự đặt), xem autoSkip. */
export function autoLogCheck(log, mark) {
  if (log && log.postedAt === mark) return "Đã tự đặt cho menu này";
  return null;
}
// Những người KHÔNG tự đặt nữa: đã có đơn ngày đó + đã được tự đặt trước đó trong ngày
export const autoSkip = (ordered, log) => new Set([...ordered, ...(Array.isArray(log?.uids) ? log.uids : [])]);
/* Lên danh sách đơn tự đặt. people = [{ uid, p (prefs), name }]; skip = Set uid bỏ qua (autoSkip, không bao giờ đè đơn).
   Người không có món nào hợp thì không đặt. Ghi thật vẫn phải kèm điều kiện "đơn chưa tồn tại" (đề phòng vừa tự đặt xong). */
export function autoPlan(items, people, skip, rnd = Math.random, pop = {}) {
  const out = [];
  for (const { uid, p, name } of people) {
    if (!p?.autoOn || skip.has(uid)) continue;
    const pick = autoPick(items, p, rnd, pop);
    if (!pick.length) continue;
    const lines = pick.map(i => ({ id: i.id, name: clip(i.name, 120), price: Math.round(+i.price || 0), qty: 1 }));
    out.push({ uid, name: clip(name || "Bạn", 100), lines, total: lines.reduce((a, i) => a + i.price, 0) });
  }
  return out;
}
// Nội dung đơn ghi vào days/{ngày}/orders/{uid}
export const autoOrderDoc = (o, now) => ({ name: o.name, uid: o.uid, items: o.lines, note: "", total: o.total, at: now, paidClaim: false, paid: false, auto: true });

export const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
