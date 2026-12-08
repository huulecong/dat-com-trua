/* Logic tự đặt món — thuần, không đọc/ghi Firestore, nên dùng chung cho:
 *   - Worker thật (src/index.js lo phần đọc/ghi Firestore + gửi thông báo)
 *   - Bài test (test/auto.test.mjs, chạy `npm test` trong worker/)
 *   - Bản demo trên máy (demo/mock/config.js giả lập /notify bằng chính các hàm này)
 * Sửa luật chọn món ở ĐÂY, không chép sang chỗ khác.
 */

// Từ khoá theo câu trả lời khảo sát (tên món đã qua normName: chữ thường, cách nhau đúng 1 dấu cách, có dấu cách 2 đầu)
const PORK = "heo | lợn | sườn | ba chỉ | ba rọi | xá xíu | chả | giò | nem | lạp xưởng | bì | xíu mại | chà bông | thịt(?! (?:bò|bê|gà|vịt|ngan|dê|cừu|trâu|ếch|cá|chó|thỏ|chim|ngỗng) )"; // "thịt" trơn (thịt kho, thịt cuộn…) = heo
const SEAFOOD = "tôm | mực | hải sản | cua | ghẹ | nghêu | sò | ốc | hến | hàu | bạch tuộc | tép | ruốc | riêu";
const OFFAL = "lòng | gan | dồi | tim | cật | bao tử | huyết | tiết";
/* Mọi chữ cho biết món có thịt / cá / hải sản (kể cả tên món mặn quen thuộc không ghi tên thịt: bún riêu, cơm tấm, hủ tiếu Nam Vang…,
   và nước mắm, mỡ hành). Món có chữ "chay" thì bỏ hết các chữ này (gà chay, chả giò chay, phở chay…). */
const ANIMAL = ["gà", "vịt", "ngan", "ngỗng", "chim", "cút", "bò", "bê", "trâu", "dê", "cừu", "thỏ", "ếch", "lươn", "heo", "lợn", "sườn", "thịt",
  "ba chỉ", "ba rọi", "xá xíu", "chả", "giò", "nem", "lạp xưởng", "xúc xích", "pate", "bì", "xíu mại", "chà bông", "tóp mỡ", "mỡ", "sụn", "xương", "móng",
  "má đùi", "đùi", "ức", "cánh", "nạm", "gầu", "gân", "tái", "cá", "tôm", "mực", "hải sản", "cua", "ghẹ", "nghêu", "sò", "ốc", "hến", "hàu", "bạch tuộc",
  "tép", "ruốc", "riêu", "mắm", "lòng", "gan", "dồi", "tim", "cật", "bao tử", "huyết", "tiết"];
// Tên món mặn quen thuộc không ghi tên thịt (giữ nguyên trong tên để còn biết là phở, hủ tiếu… khi là bản chay)
const MEAT_DISH = ["dương châu", "nam vang", "cơm tấm", "bánh canh", "bò bía", "mì quảng", "hoành thánh", "há cảo", "kho quẹt", "canh chua", "bánh xèo",
  "phở", "hủ tiếu", "gỏi cuốn", "bánh cuốn", "bánh bao", "bánh bột lọc", "bánh bèo", "xôi mặn", "lẩu"];
const re = s => new RegExp(` (?:${s.replace(/ \| /g, "|")}) `);
export const KW = {
  "Gà": re("gà | vịt | ngan | ngỗng | má đùi"), "Heo / sườn": re(PORK), "Bò": re("bò | bê | nạm | gầu"), "Cá": re("cá"),
  "Tôm, mực, hải sản": re(SEAFOOD), "Trứng": re("trứng"), "Đậu hũ, rau, món chay": re("đậu | tàu hủ | tàu hũ | rau | chay | nấm | salad"),
  "Bún / phở / mì": re("bún | phở | mì | miến | hủ tiếu | nui | bánh canh"), "Món kho đậm đà": re("kho | rim | ram"), "Món xào": re("xào"),
  "Canh, món thanh đạm": re("canh | luộc | hấp"), "Món chiên giòn": re("chiên | rán | giòn | quay"),
  // Không ăn được / dị ứng: thà bỏ nhầm món còn hơn đặt nhầm
  "Heo": re(PORK), "Hải sản": re(SEAFOOD), "Đậu phộng": re("đậu phộng | lạc"), "Nội tạng": re(OFFAL),
  "Ăn chay": re([...ANIMAL, ...MEAT_DISH, "trứng"].join(" | ")), // chay kiểu Việt: không thịt, cá, hải sản, trứng, nước mắm
  "cay": re("cay | ớt | sa tế | xả ớt | sả ớt")
};
// Món chay thật (tên đã qua normName). "Đậu hũ nhồi thịt", "rau muống xào bò" có chữ đậu / rau nhưng là món mặn.
export const isVeg = s => / chay /.test(s) || !KW["Ăn chay"].test(s);
// Khớp món không ăn được: "Ăn chay" = mọi món không chay (món ghi "chay" luôn được)
export const avoidHit = (a, s) => a === "Ăn chay" ? !isVeg(s) : !!KW[a]?.test(s);
// Khớp món thích: "Đậu hũ, rau, món chay" chỉ tính món chay thật
export const likeHit = (l, s) => !!KW[l]?.test(s) && (l !== "Đậu hũ, rau, món chay" || isVeg(s));
// Món thêm / đồ uống: không tự đặt thay cho suất chính
export const EXTRA = / thêm | trà | nước ngọt | nước suối | cà phê | cafe | sinh tố | chè | sữa | coca | pepsi | bia /;
// Đúng 1 dấu cách giữa các chữ: từ khoá nhiều chữ ("đậu phộng", "hải sản") mới khớp được.
// Sửa luôn tên món dễ nhầm: "nấm đùi gà" là nấm, "trứng gà / hột vịt" là trứng; món có chữ "chay" bỏ hết chữ chỉ thịt
const STRIP = new RegExp(`(?<= )(?:${ANIMAL.join("|")}) `, "g");
export const normName = n => {
  let s = " " + String(n || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  s = s.replace(/ nấm đùi(?: gà)? /g, " nấm ").replace(/ (?:trứng|hột) (?:gà|vịt|cút|ngỗng) /g, " trứng ")
    .replace(/ (?:tàu hủ|tàu hũ|đậu phụ) /g, " đậu hũ ");
  if (/ chay /.test(s)) { let t; do { t = s; s = s.replace(STRIP, ""); } while (s !== t); }
  return s;
};
/* Icon minh hoạ theo tên món (app dùng). Bánh mì trước "mì"; món mặn trước món chay ("đậu hũ nhồi thịt" là 🍖). */
const ICONS = [[/ bánh mì /, "🥖"], [KW["Gà"], "🍗"], [re(PORK), "🍖"], [KW["Bò"], "🥩"], [KW["Cá"], "🐟"], [re(SEAFOOD), "🦐"],
  [/ cháo | súp /, "🥣"], [re("bún | phở | mì | miến | hủ tiếu | nui | bánh canh"), "🍜"], [/ trứng /, "🍳"], [/ nấm /, "🍄"],
  [/ chay | rau | salad | đậu | cải | bí | su su | khổ qua | mướp | cà tím | đậu que | bắp /, "🥗"],
  [/ trà | nước | cà phê | cafe | sinh tố | chè | sữa | coca | pepsi | bia /, "🧋"], [/ cơm /, "🍚"]];
export const dishIcon = name => { const s = normName(name); for (const [r, e] of ICONS) if (r.test(s)) return e; return "🍱"; };

/* Âm lịch Việt Nam (múi giờ +7), thuật toán Hồ Ngọc Đức: chỉ cần ngày âm trong tháng (mùng 1, rằm) */
const jdOf = (d, m, y) => { const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045; };
function newMoonDay(k) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = Math.PI / 180, sin = x => Math.sin(x * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  const jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * sin(166.56 + 132.87 * T - 0.009173 * T2);
  const c = (0.1734 - 0.000393 * T) * sin(M) + 0.0021 * sin(2 * M) - 0.4068 * sin(Mpr) + 0.0161 * sin(2 * Mpr) - 0.0004 * sin(3 * Mpr)
    + 0.0104 * sin(2 * F) - 0.0051 * sin(M + Mpr) - 0.0074 * sin(M - Mpr) + 0.0004 * sin(2 * F + M) - 0.0004 * sin(2 * F - M)
    - 0.0006 * sin(2 * F + Mpr) + 0.0010 * sin(2 * F - Mpr) + 0.0005 * sin(2 * Mpr + M);
  const dt = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Math.floor(jd1 + c - dt + 0.5 + 7 / 24);
}
// "YYYY-MM-DD" (dương lịch) → { d: ngày âm 1..30, len: số ngày của tháng âm đó (29 tháng thiếu, 30 tháng đủ) }
export function lunarInfo(day) {
  const [y, m, d] = day.split("-").map(Number), jd = jdOf(d, m, y);
  const k = Math.floor((jd - 2415021.076998695) / 29.530588853);
  let start = newMoonDay(k + 1), next = newMoonDay(k + 2);
  if (start > jd) { next = start; start = newMoonDay(k); }
  return { d: jd - start + 1, len: next - start };
}
export const lunarDay = day => lunarInfo(day).d;
/* Ăn chay theo ngày, lưu trong khảo sát:
   - vegLunar: các ngày âm lịch [1..30], tuỳ người (mùng 1 + rằm, tứ trai 1 14 15 30, thập trai…).
     Tháng thiếu (29 ngày) thì ai ăn ngày 30 sẽ ăn vào ngày 29 (ngày cuối tháng).
   - vegDays: các thứ trong tuần ("Thứ 2".."Thứ 6"), hoặc ["Không"] = không ăn chay ngày nào.
     Bản khảo sát đầu tiên lưu "Mùng 1 âm lịch" / "Rằm (15 âm lịch)" ở vegDays: vẫn đọc được.
   Ngày chay thì coi như chọn thêm "Ăn chay" trong "Không ăn được" (chỉ chọn món chay). */
export const VEG_WEEKDAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6"];
export const VEG_PRESETS = [["Mùng 1 & rằm", [1, 15]], ["Tứ trai", [1, 14, 15, 30]], ["Thập trai", [1, 8, 14, 15, 18, 23, 24, 28, 29, 30]]];
export function vegLunarOf(p) {
  const v = Array.isArray(p?.vegDays) ? p.vegDays : [];
  const set = new Set((Array.isArray(p?.vegLunar) ? p.vegLunar : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 30));
  if (v.includes("Mùng 1 âm lịch")) set.add(1);
  if (v.includes("Rằm (15 âm lịch)")) set.add(15);
  return [...set].sort((a, b) => a - b);
}
export function isVegDay(p, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return false;
  const v = Array.isArray(p?.vegDays) ? p.vegDays : [], lunar = vegLunarOf(p);
  const wd = new Date(day + "T00:00:00Z").getUTCDay();
  if (v.includes(wd ? `Thứ ${wd + 1}` : "Chủ nhật")) return true;
  if (!lunar.length) return false;
  const { d, len } = lunarInfo(day);
  return lunar.includes(d) || (d === len && len === 29 && lunar.includes(30));
}
// Mô tả ngắn cho người đọc / prompt AI: "ăn chay ngày 1, 15 âm lịch, thứ 6"
export function vegText(p) {
  const lunar = vegLunarOf(p), wk = (Array.isArray(p?.vegDays) ? p.vegDays : []).filter(x => /^Thứ|^Chủ/.test(x));
  return [lunar.length ? `ngày ${lunar.join(", ")} âm lịch` : "", wk.join(", ").toLowerCase()].filter(Boolean).join(", ");
}
// Khảo sát dùng cho một ngày cụ thể: ngày chay thì thêm "Ăn chay" vào danh sách không ăn
export const prefsOn = (p, day) => isVegDay(p, day) && !(p.avoid || []).includes("Ăn chay") ? { ...p, avoid: [...(p.avoid || []), "Ăn chay"] } : p;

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
    const bad = avoid.find(a => avoidHit(a, s));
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
    const liked = likes.filter(l => likeHit(l, s)).length;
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
export function autoPlan(items, people, skip, rnd = Math.random, pop = {}, day = "") {
  const out = [];
  for (const { uid, p, name } of people) {
    if (!p?.autoOn || skip.has(uid)) continue;
    const pick = autoPick(items, prefsOn(p, day), rnd, pop); // ngày ăn chay của người đó: chỉ món chay
    if (!pick.length) continue;
    const lines = pick.map(i => ({ id: i.id, name: clip(i.name, 120), price: Math.round(+i.price || 0), qty: 1 }));
    out.push({ uid, name: clip(name || "Bạn", 100), lines, total: lines.reduce((a, i) => a + i.price, 0) });
  }
  return out;
}
// Nội dung đơn ghi vào days/{ngày}/orders/{uid}
export const autoOrderDoc = (o, now) => ({ name: o.name, uid: o.uid, items: o.lines, note: "", total: o.total, at: now, paidClaim: false, paid: false, auto: true });

export const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
