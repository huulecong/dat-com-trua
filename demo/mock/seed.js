// Dữ liệu seed: menu + đơn mỗi ngày làm việc trong ~3 tháng gần nhất, menu ngày làm việc kế tiếp đang mở.
// Ngẫu nhiên có hạt giống cố định nên lần nào seed cũng ra giống nhau (trừ ngày tháng, tính theo hôm nay).
const DISHES = [
  ["Cơm gà luộc lá chanh", 35000], ["Cơm gà chiên giòn", 40000], ["Cơm gà xối mỡ", 40000], ["Cơm sườn nướng", 40000],
  ["Cơm thịt kho trứng", 35000], ["Cơm ba chỉ quay", 45000], ["Cơm bò xào rau cải", 45000], ["Bún bò Huế cay", 45000],
  ["Cơm cá kho tộ", 40000], ["Cơm cá hồi áp chảo", 55000], ["Cơm tôm rim thịt", 40000], ["Cơm mực xào sa tế", 45000],
  ["Cơm đậu hũ sốt cà", 30000], ["Cơm chay nấm xào", 30000], ["Phở bò tái", 45000], ["Bún chả Hà Nội", 40000],
  ["Cơm trứng chiên thịt bằm", 30000], ["Canh chua cá lóc", 35000], ["Cơm vịt quay", 45000], ["Mì xào hải sản", 50000]
];
const EXTRA = [["Trứng ốp la thêm", 7000], ["Canh rong biển", 10000], ["Trà đào", 15000]];
// Khẩu vị từng người (chỉ số món hay chọn) để báo cáo "hay ăn nhất" có ý nghĩa
const FAV = {
  u_admin: [3, 4, 8, 14], u_anh: [0, 9, 12, 17], u_bao: [5, 6, 7, 11], u_ha: [12, 13, 0, 15],
  u_long: [1, 3, 5, 18], u_tram: [9, 10, 19, 17], u_linh: [15, 14, 16, 2], u_huy: [6, 7, 11, 1]
};
const pad2 = n => String(n).padStart(2, "0");
const keyOf = t => `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
const vnNowDate = () => new Date(Date.now() + 7 * 36e5);
const vnMs = (key, h, m) => { const [y, mo, d] = key.split("-").map(Number); return Date.UTC(y, mo - 1, d, h, m) - 7 * 36e5; };
const isWeekday = key => { const w = new Date(key + "T00:00:00Z").getUTCDay(); return w >= 1 && w <= 5; };
const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number); return keyOf(new Date(Date.UTC(y, m - 1, d + n))); };

export function seed(users) {
  let s = 20261206;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const D = {};
  const now = vnNowDate(), today = keyOf(now), mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  // Ngày đang nhận đơn: hôm nay nếu là ngày làm việc và chưa tới 10:30, không thì ngày làm việc kế tiếp
  let active = today;
  if (!isWeekday(active) || mins >= 630) { do active = addDays(active, 1); while (!isWeekday(active)); }

  const menuFor = (day, n = 7) => {
    const ids = new Set(); while (ids.size < n) ids.add(Math.floor(rnd() * DISHES.length));
    // luôn có món ruột của vài người để đơn hợp khẩu vị
    for (const u of users) if (rnd() < 0.35) ids.add(pick(FAV[u.uid]));
    const items = [...ids].map(i => ({ id: "d" + i, name: DISHES[i][0], price: DISHES[i][1] }));
    EXTRA.forEach((e, k) => items.push({ id: "x" + k, name: e[0], price: e[1] }));
    return { date: day, items, note: rnd() < 0.2 ? "Hôm nay quán tặng thêm chè đậu xanh 🍮" : "", status: "auto", postedAt: vnMs(day, 7, 30), closeAt: vnMs(day, 10, 30), imageCount: 0 };
  };

  // Lịch sử: ngày làm việc từ đầu tháng của 2 tháng trước tới hôm qua
  const start = (() => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)); return keyOf(d); })();
  for (let day = start; day < active; day = addDays(day, 1)) {
    if (!isWeekday(day) || day === active) continue;
    const menu = menuFor(day); D[`menus/${day}`] = menu;
    const daysAgo = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
    for (const u of users) {
      if (rnd() < 0.18) continue; // nghỉ / ăn ngoài
      const fav = FAV[u.uid].map(i => "d" + i).filter(id => menu.items.some(m => m.id === id));
      const main = fav.length && rnd() < 0.7 ? pick(fav) : pick(menu.items.filter(m => m.id.startsWith("d"))).id;
      const items = [{ id: main, qty: 1 }];
      if (rnd() < 0.2) items.push({ id: pick(["x0", "x1", "x2"]), qty: 1 });
      const full = items.map(i => { const m = menu.items.find(x => x.id === i.id); return { id: i.id, name: m.name, price: m.price, qty: i.qty }; });
      const total = full.reduce((a, i) => a + i.price * i.qty, 0);
      // Bữa cũ đã trả; tuần này vài người chưa trả / báo đã chuyển
      const paid = daysAgo > 10 ? rnd() > 0.03 : rnd() < 0.45;
      D[`days/${day}/orders/${u.uid}`] = {
        name: u.name, uid: u.uid, items: full, note: rnd() < 0.12 ? pick(["Ít cơm", "Không hành", "Thêm nước mắm", "Nhiều rau"]) : "",
        total, at: vnMs(day, 8 + Math.floor(rnd() * 2), Math.floor(rnd() * 60)), paidClaim: !paid && rnd() < 0.4, paid
      };
    }
  }
  // Menu đang mở + vài người đã đặt
  const menu = menuFor(active, 8); D[`menus/${active}`] = menu;
  for (const uid of ["u_bao", "u_ha", "u_long"]) {
    const u = users.find(x => x.uid === uid), m = menu.items.find(x => x.id === "d" + FAV[uid][0]) || menu.items[0];
    D[`days/${active}/orders/${uid}`] = { name: u.name, uid, items: [{ id: m.id, name: m.name, price: m.price, qty: 1 }], note: "", total: m.price, at: Date.now() - 36e5, paidClaim: false, paid: false };
  }
  D["config/current"] = { day: active, at: Date.now() };
  D["config/settings"] = { bankBin: "970436", accountNo: "0123456789", accountName: "QUAN LY BONBON", deadline: "10:30", deadlineMin: 630 };
  for (const u of users) {
    D[`users/${u.uid}`] = { name: u.name, email: u.email, lastSeen: Date.now() };
    if (u.admin) D[`admins/${u.email}`] = {};
  }
  // Minh Anh đã làm khảo sát (xem gợi ý ngay); những người khác chưa (xem luồng khảo sát)
  D["prefs/u_anh"] = { likes: ["Gà", "Canh, món thanh đạm", "Đậu hũ, rau, món chay"], avoid: ["Hải sản"], spicy: "Không ăn cay", goal: "Healthy, ít dầu mỡ", budget: 45000, variety: "Thích thử món mới", note: "Đang giảm cân, ưu tiên nhiều rau", updatedAt: Date.now() };
  /* Tự đặt món: mỗi người một tình huống để kiểm tra (admin đăng menu ngày khác → xem ai được đặt món gì).
     Menu đang mở coi như đã tự đặt rồi (sổ sent/auto) nên sửa menu hôm nay không đặt lại, đúng như Worker. */
  const auto = (uid, extra) => { D[`prefs/${uid}`] = { likes: [], avoid: [], spicy: "", goal: "", budget: 0, variety: "", note: "", updatedAt: Date.now(), autoOn: true, autoCount: 1, autoMax: 0, ...extra }; };
  D["prefs/u_anh"] = { ...D["prefs/u_anh"], autoOn: true, autoCount: 1, autoMax: 45000 };           // healthy, không hải sản, không cay
  auto("u_tram", { likes: ["Cá", "Tôm, mực, hải sản"], autoCount: 2, autoMax: 55000, note: "Demo: 2 món, thích cá + hải sản" });
  auto("u_linh", { avoid: ["Ăn chay"], note: "Demo: ăn chay, menu không có món chay thì không được đặt" });
  auto("u_huy", { likes: ["Bò", "Món xào"], spicy: "Càng cay càng tốt", autoMax: 30000, note: "Demo: giá tối đa 30k" });
  auto("u_bao", { likes: ["Heo / sườn"], note: "Demo: thích heo / sườn. Tự chọn món trước khi admin đăng thì không bị đè" });
  auto("u_ha", { autoOn: false, likes: ["Gà"], note: "Demo: đã tắt tự đặt" });
  D[`sent/auto-${active}`] = { postedAt: String(menu.postedAt), at: Date.now() };
  return D;
}
