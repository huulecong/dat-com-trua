// Test luật tự đặt món (worker/src/auto.js). Chạy: cd worker && npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPick, autoGate, autoLogCheck, autoSkip, autoPlan, autoOrderDoc, normName, popularity } from "../src/auto.js";

const fixed = () => 0; // bỏ phần ngẫu nhiên khi cùng điểm để kết quả cố định
const MENU = [
  { id: "ga", name: "Cơm gà luộc lá chanh", price: 35000 },
  { id: "chien", name: "Cơm gà chiên giòn", price: 40000 },
  { id: "bachi", name: "Cơm ba chỉ quay", price: 45000 },
  { id: "bo", name: "Bún bò Huế cay", price: 45000 },
  { id: "muc", name: "Cơm mực xào sa tế", price: 45000 },
  { id: "tom", name: "Mì xào hải sản", price: 50000 },
  { id: "cahoi", name: "Cơm cá hồi áp chảo", price: 55000 },
  { id: "dauhu", name: "Cơm đậu hũ sốt cà", price: 30000 },
  { id: "chay", name: "Cơm chay nấm xào", price: 30000 },
  { id: "lac", name: "Xôi đậu phộng", price: 25000 },
  { id: "trung", name: "Trứng ốp la thêm", price: 7000 },
  { id: "tra", name: "Trà đào", price: 15000 },
  { id: "free", name: "Canh tặng kèm", price: 0 }
];
const ids = list => list.map(i => i.id);

test("tên món nhiều chữ khớp được từ khoá nhiều chữ (lỗi 2 dấu cách cũ)", () => {
  assert.equal(normName("Xôi  đậu-phộng"), " xôi đậu phộng ");
  assert.equal(normName("Mì xào HẢI SẢN"), " mì xào hải sản ");
});

test("dị ứng: không bao giờ chọn món có thứ không ăn được", () => {
  const p = { autoOn: true, autoCount: 3, likes: ["Tôm, mực, hải sản", "Bún / phở / mì"], avoid: ["Hải sản", "Đậu phộng"] };
  for (let k = 0; k < 50; k++) {
    const got = ids(autoPick(MENU, p));
    for (const bad of ["muc", "tom", "lac"]) assert.ok(!got.includes(bad), `chọn nhầm ${bad}: ${got}`);
  }
});

test("ăn chay: không chọn món có thịt / cá / trứng; không có món chay thì không đặt", () => {
  const p = { autoOn: true, autoCount: 3, avoid: ["Ăn chay"] };
  assert.deepEqual(ids(autoPick(MENU, p, fixed)).sort(), ["chay", "dauhu", "lac"].sort());
  const meatOnly = MENU.filter(i => ["ga", "bo", "bachi"].includes(i.id));
  assert.deepEqual(autoPick(meatOnly, p), []);
});

test("ăn chay / không ăn heo: bắt cả tên món không ghi chữ \"thịt\"", () => {
  const veg = { autoCount: 3, avoid: ["Ăn chay"] }, pork = { autoCount: 3, avoid: ["Heo"] };
  for (const name of ["Cơm ba chỉ quay", "Mì xào hải sản", "Cơm cua rang", "Bún ốc", "Cơm trứng chiên thịt bằm", "Cơm thịt kho trứng", "Cơm sườn nướng", "Bánh mì pate", "Cháo lòng"])
    assert.deepEqual(autoPick([{ id: "x", name, price: 30000 }], veg), [], `người ăn chay bị đặt: ${name}`);
  for (const name of ["Cơm thịt kho trứng", "Cơm trứng chiên thịt bằm", "Cơm ba rọi chiên", "Cơm lạp xưởng", "Bún chả Hà Nội"])
    assert.deepEqual(autoPick([{ id: "x", name, price: 30000 }], pork), [], `người không ăn heo bị đặt: ${name}`);
  for (const name of ["Cơm chay nấm xào", "Cơm đậu hũ sốt cà", "Rau muống xào tỏi"])
    assert.equal(autoPick([{ id: "x", name, price: 30000 }], veg).length, 1, `món chay bị bỏ nhầm: ${name}`);
});

test("không ăn cay: bỏ món cay / sa tế", () => {
  const p = { autoOn: true, autoCount: 3, spicy: "Không ăn cay", likes: ["Bò", "Tôm, mực, hải sản"] };
  for (let k = 0; k < 50; k++) {
    const got = ids(autoPick(MENU, p));
    assert.ok(!got.includes("bo") && !got.includes("muc"), got.join());
  }
});

test("giá tối đa mỗi món: không chọn món đắt hơn", () => {
  const p = { autoOn: true, autoCount: 3, autoMax: 35000 };
  for (let k = 0; k < 50; k++) for (const it of autoPick(MENU, p)) assert.ok(it.price <= 35000, it.name);
  assert.deepEqual(autoPick(MENU, { autoOn: true, autoMax: 20000 }), [], "không món nào rẻ đủ thì không đặt");
});

test("không tự đặt món thêm, đồ uống, món 0đ", () => {
  const p = { autoOn: true, autoCount: 3, likes: ["Trứng"] };
  for (let k = 0; k < 50; k++) {
    const got = ids(autoPick(MENU, p));
    for (const bad of ["trung", "tra", "free"]) assert.ok(!got.includes(bad), got.join());
  }
});

test("số món: đúng autoCount, giới hạn 1–3", () => {
  assert.equal(autoPick(MENU, { autoCount: 2 }).length, 2);
  assert.equal(autoPick(MENU, { autoCount: 9 }).length, 3);
  assert.equal(autoPick(MENU, { autoCount: 0 }).length, 1);
  assert.equal(autoPick(MENU, {}).length, 1);
});

test("ưu tiên món thích + mục tiêu healthy", () => {
  const p = { autoOn: true, autoCount: 1, likes: ["Gà", "Canh, món thanh đạm"], goal: "Healthy, ít dầu mỡ" };
  assert.deepEqual(ids(autoPick(MENU, p, fixed)), ["ga"]); // gà + luộc + healthy, gà chiên bị trừ điểm
});

test("cổng: chỉ đặt khi menu còn nhận đơn và có món", () => {
  const now = Date.parse("2026-12-07T01:00:00Z");
  const m = { items: MENU, postedAt: 123, status: "auto" };
  assert.equal(autoGate(null, now + 1, now).skipped, "Chưa có menu");
  assert.equal(autoGate(m, now - 1, now).skipped, "Đã chốt đơn");
  assert.equal(autoGate({ ...m, status: "closed" }, now + 1e6, now).skipped, "Đã chốt đơn");
  assert.equal(autoGate({ ...m, status: "open" }, now - 1, now).skipped, undefined, "admin mở thêm giờ vẫn đặt");
  assert.equal(autoGate({ ...m, items: [] }, now + 1, now).skipped, "Chưa có menu");
  assert.equal(autoGate(m, now + 1, now).mark, "123");
});

test("sổ đã đặt: mỗi lần đăng / sửa menu chạy một lần; người đã được tự đặt trong ngày không bị đặt lại", () => {
  assert.equal(autoLogCheck(null, "123"), null);
  assert.equal(autoLogCheck({ postedAt: "123" }, "123"), "Đã tự đặt cho menu này");
  assert.equal(autoLogCheck({ postedAt: "100", uids: ["a"] }, "123"), null, "admin đăng lại / sửa menu: chạy lại cho người chưa có đơn");
  const skip = autoSkip(new Set(["b"]), { postedAt: "100", uids: ["a"] });
  assert.deepEqual([...skip].sort(), ["a", "b"], "a đã được tự đặt (có thể đã huỷ) → không đặt lại");
  const people = [{ uid: "a", p: { autoOn: true } }, { uid: "b", p: { autoOn: true } }, { uid: "c", p: { autoOn: true } }];
  assert.deepEqual(autoPlan(MENU, people, skip, fixed).map(o => o.uid), ["c"]);
});

test("xếp hạng: hợp khảo sát trước, rồi giá cao sát giá tối đa", () => {
  // Không thích gì đặc biệt, tối đa 45k: chọn món 45k chứ không phải món 30k
  const got = autoPick(MENU, { autoCount: 3, autoMax: 45000 }, fixed);
  assert.ok(got.every(i => i.price === 45000), got.map(i => i.name).join());
  // Không đặt giá tối đa, không ngân sách: món đắt nhất trước
  assert.equal(autoPick(MENU, { autoCount: 1 }, fixed)[0].id, "cahoi");
  // Giá tối đa 40k: gà chiên 40k sát giá hơn gà luộc 35k khi cùng hợp khẩu vị
  assert.equal(autoPick(MENU, { autoMax: 40000, likes: ["Gà"] }, fixed)[0].id, "chien");
  // Món thích vẫn thắng món đắt hơn mà không hợp
  assert.equal(autoPick(MENU, { autoMax: 55000, likes: ["Đậu hũ, rau, món chay"] }, fixed)[0].id, "dauhu");
  // Có ngân sách khảo sát (không autoMax): ưu tiên sát ngân sách, món vượt ngân sách bị đẩy xuống
  assert.ok(autoPick(MENU, { autoCount: 3, budget: 45000 }, fixed).every(i => i.price === 45000));
});

test("món ngon: cùng giá cùng độ hợp thì món văn phòng hay đặt lên trước", () => {
  const pop = popularity([
    { items: [{ name: "Mì xào hải sản ", qty: 1 }, { name: "Trà đào", qty: 3 }] },
    { items: [{ name: "Cơm mực xào sa tế", qty: 1 }] },
    { items: [{ name: "Cơm mực xào sa tế", qty: 2 }] }
  ]);
  assert.equal(pop[normName("Cơm mực xào sa tế")], 3);
  assert.equal(pop[normName("Trà đào")], undefined, "đồ uống không tính");
  const p = { autoCount: 1, autoMax: 45000 };
  assert.equal(autoPick(MENU, p, fixed, pop)[0].id, "muc");
  // Độ hợp khảo sát vẫn quan trọng hơn món phổ biến
  assert.equal(autoPick(MENU, { ...p, likes: ["Bò"] }, fixed, pop)[0].id, "bo");
});

test("lên đơn: bỏ người tắt tự đặt, người đã có đơn, người không có món hợp", () => {
  const people = [
    { uid: "a", name: "An", p: { autoOn: true, autoCount: 2, autoMax: 45000 } },
    { uid: "b", name: "Bình", p: { autoOn: true } },                       // đã tự chọn món → không đè
    { uid: "c", name: "Chi", p: { autoOn: false } },                       // đã tắt
    { uid: "d", name: "Dũng", p: { autoOn: true, autoMax: 10000 } },       // không món nào đủ rẻ
    { uid: "e", name: "  Em  ", p: { autoOn: true, avoid: ["Ăn chay"] } }
  ];
  const plan = autoPlan(MENU, people, new Set(["b"]), fixed);
  assert.deepEqual(plan.map(o => o.uid), ["a", "e"]);
  const a = plan[0];
  assert.equal(a.lines.length, 2);
  assert.equal(a.total, a.lines.reduce((s, i) => s + i.price * i.qty, 0));
  assert.ok(a.lines.every(i => i.qty === 1 && typeof i.id === "string"));
  assert.equal(plan[1].name, "Em");
  const doc = autoOrderDoc(a, 42);
  assert.deepEqual(Object.keys(doc).sort(), ["at", "auto", "items", "name", "note", "paid", "paidClaim", "total", "uid"]);
  assert.equal(doc.auto, true); assert.equal(doc.paid, false); assert.equal(doc.uid, "a");
});

test("món phụ nhiều từ khoá không lấn món chính (lỗi Trứng chiên thịt bằm 20k)", () => {
  const menu = [
    { id: "trung", name: "Trứng chiên thịt bằm", price: 20000 },
    { id: "ga", name: "Gà ta xào lá chúc", price: 45000 },
    { id: "dauhu", name: "Đậu hủ muối sả chiên", price: 35000 },
    { id: "cuon", name: "Thịt cuộn lá lốt nướng", price: 40000 },
    { id: "ca", name: "Cá rô đồng kho tộ", price: 45000 },
    { id: "cuon3", name: "Thịt cuộn lá lốt (3 cái)", price: 10000 }
  ];
  const p = { autoCount: 1, likes: ["Bò", "Heo / sườn", "Gà", "Món chiên giòn"], avoid: ["Hải sản"], spicy: "Cay nhẹ", goal: "Ăn no, đủ năng lượng" };
  assert.equal(autoPick(menu, p, fixed)[0].id, "ga");
  assert.deepEqual(autoPick(menu.filter(i => i.id === "cuon"), { avoid: ["Heo"] }), [], "thịt cuộn = heo");
  assert.equal(autoPick([{ id: "x", name: "Cơm thịt bò xào", price: 40000 }], { avoid: ["Heo"] }).length, 1, "thịt bò không phải heo");
});

test("menu thật 09/12: không tự đặt Trứng chiên thịt bằm 20k (bằng đúng nửa món đắt nhất)", () => {
  const menu = [
    { id: "dauhu", name: "Đậu hũ nhồi thịt sốt cà", price: 40000 },
    { id: "madui", name: "Má đùi nướng sốt mắm nhĩ", price: 40000 },
    { id: "nam", name: "Nấm đùi gà xào cari sả ớt", price: 35000 },
    { id: "trung", name: "Trứng chiên thịt bằm", price: 20000 },
    { id: "sua", name: "Sữa chua uống", price: 15000 }
  ];
  const nam = { likes: ["Bò", "Heo / sườn", "Gà", "Món chiên giòn"], avoid: ["Hải sản"], spicy: "Cay nhẹ", goal: "Ăn no, đủ năng lượng" };
  const tusie = { likes: ["Gà", "Bò", "Tôm, mực, hải sản", "Trứng", "Heo / sườn", "Bún / phở / mì"], avoid: ["Cá", "Nội tạng", "Hành, ngò"], spicy: "Cay nhẹ", goal: "Ăn nhẹ, giữ dáng", budget: 60000 };
  for (const p of [nam, tusie]) for (const r of [() => 0, () => 0.999]) {
    const ids = autoPick(menu, { ...p, autoCount: 2 }, r).map(i => i.id);
    assert.equal(ids[0], "dauhu");
    assert.ok(!ids.includes("trung"), "món phụ không lọt vào 2 món đầu");
  }
});

test("điểm ngon không tính đơn tự đặt (đơn phải mang cờ auto)", () => {
  const pop = popularity([{ auto: true, items: [{ name: "Trứng chiên thịt bằm", qty: 1 }] }, { items: [{ name: "Cơm gà", qty: 1 }] }]);
  assert.equal(pop[normName("Trứng chiên thịt bằm")], undefined);
  assert.equal(pop[normName("Cơm gà")], 1);
});
