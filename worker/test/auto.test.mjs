// Test luật tự đặt món (worker/src/auto.js). Chạy: cd worker && npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPick, autoGate, autoLogCheck, autoSkip, autoPlan, autoOrderDoc, normName, popularity, lunarDay, lunarInfo, isVegDay, prefsOn, KW, isVeg, likeHit, dishIcon, vegLunarOf, vegText, VEG_PRESETS } from "../src/auto.js";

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
    // Chỉ xét món đầu: đặt 2-3 món thì món phụ vẫn có thể lọt vào ("Má đùi nướng" không có chữ "gà" nên không khớp khảo sát)
    assert.equal(autoPick(menu, { ...p, autoCount: 1 }, r)[0].id, "dauhu");
  }
});

test("điểm ngon không tính đơn tự đặt (đơn phải mang cờ auto)", () => {
  const pop = popularity([{ auto: true, items: [{ name: "Trứng chiên thịt bằm", qty: 1 }] }, { items: [{ name: "Cơm gà", qty: 1 }] }]);
  assert.equal(pop[normName("Trứng chiên thịt bằm")], undefined);
  assert.equal(pop[normName("Cơm gà")], 1);
});

test("tên món dễ nhầm: nấm đùi gà là nấm, món chay không tính thịt, trứng gà là trứng", () => {
  assert.ok(!KW["Gà"].test(normName("Nấm đùi gà xào cari sả ớt")));
  assert.ok(!KW["Ăn chay"].test(normName("Nấm đùi gà xào cari sả ớt")), "người ăn chay vẫn được chọn nấm đùi gà");
  assert.ok(!KW["Ăn chay"].test(normName("Gà chay xào sả")));
  assert.ok(!KW["Heo"].test(normName("Cơm chả chay")));
  assert.ok(KW["Trứng"].test(normName("Trứng gà ốp la")) && !KW["Gà"].test(normName("Trứng gà ốp la")));
  assert.ok(KW["Gà"].test(normName("Cơm gà xào nấm")), "gà xào nấm vẫn là gà");
});

test("âm lịch: Tết, rằm", () => {
  assert.equal(lunarDay("2025-01-29"), 1); // Tết Ất Tỵ
  assert.equal(lunarDay("2026-02-17"), 1); // Tết Bính Ngọ
  assert.equal(lunarDay("2026-03-03"), 15); // Rằm tháng Giêng
  assert.equal(lunarDay("2027-02-06"), 1); // Tết Đinh Mùi
});

test("ngày ăn chay: mùng 1, rằm, thứ trong tuần; ngày chay thì tự đặt chỉ chọn món chay", () => {
  const p = { autoOn: true, likes: ["Gà"], vegDays: ["Mùng 1 âm lịch", "Thứ 6"] };
  assert.ok(isVegDay(p, "2026-02-17")); // mùng 1
  assert.ok(!isVegDay(p, "2026-03-03")); // rằm nhưng không chọn rằm
  assert.ok(isVegDay(p, "2026-12-11")); // thứ 6
  assert.ok(!isVegDay(p, "2026-12-10"));
  assert.ok(!isVegDay({ vegDays: ["Không"] }, "2026-02-17"));
  assert.deepEqual(prefsOn(p, "2026-12-10"), p, "ngày thường giữ nguyên khảo sát");
  const menu = [
    { id: "ga", name: "Cơm gà xối mỡ", price: 40000 },
    { id: "nam", name: "Nấm đùi gà xào cari sả ớt", price: 35000 },
    { id: "trung", name: "Trứng chiên thịt bằm", price: 30000 }
  ];
  assert.equal(autoPlan(menu, [{ uid: "a", p }], new Set(), fixed, {}, "2026-12-10")[0].lines[0].id, "ga");
  assert.equal(autoPlan(menu, [{ uid: "a", p }], new Set(), fixed, {}, "2026-12-11")[0].lines[0].id, "nam");
  assert.equal(autoPlan(menu.filter(i => i.id !== "nam"), [{ uid: "a", p }], new Set(), fixed, {}, "2026-12-11").length, 0, "ngày chay mà không có món chay thì không đặt");
});

/* Bảng món thật / dễ nhầm: [tên, chay?, icon]. Chay kiểu Việt: không thịt, cá, hải sản, trứng, nước mắm, mỡ. */
const DISHES = [
  // chay thật, tên có chữ thịt / gà
  ["Nấm đùi gà xào cari sả ớt", true, "🍄"], ["Nấm đùi gà kho tiêu", true, "🍄"], ["Nấm đùi xào bơ tỏi", true, "🍄"],
  ["Gà chay xào sả ớt", true, "🥗"], ["Chả giò chay", true, "🥗"], ["Sườn non chay rim", true, "🥗"], ["Cá kho tộ chay", true, "🥗"],
  ["Thịt kho chay", true, "🥗"], ["Bò lúc lắc chay", true, "🥗"], ["Phở chay", true, "🍜"], ["Bún riêu chay", true, "🍜"],
  ["Mì xào chay", true, "🍜"], ["Cơm chiên dương châu chay", true, "🥗"], ["Lẩu nấm chay", true, "🍄"], ["Bánh mì chay", true, "🥖"],
  ["Đậu hủ chiên sả", true, "🥗"], ["Đậu hũ sốt cà chua", true, "🥗"], ["Tàu hủ ky chiên giòn", true, "🥗"], ["Đậu phụ rán", true, "🥗"],
  ["Rau muống xào tỏi", true, "🥗"], ["Canh bí đỏ", true, "🥗"], ["Su su xào", true, "🥗"], ["Đậu que xào", true, "🥗"],
  ["Cơm chay thập cẩm", true, "🥗"], ["Canh chua chay", true, "🥗"], ["Cà ri chay", true, "🥗"], ["Salad trộn dầu giấm", true, "🥗"],
  // mặn, tên có chữ chay / đậu / rau / nấm
  ["Đậu hũ nhồi thịt sốt cà", false, "🍖"], ["Đậu hủ non sốt thịt bằm", false, "🍖"], ["Đậu hũ dồn thịt", false, "🍖"],
  ["Rau muống xào bò", false, "🥩"], ["Canh rau ngót thịt bằm", false, "🍖"], ["Cơm gà xào nấm", false, "🍗"], ["Nấm nhồi thịt hấp", false, "🍖"],
  ["Canh bí đỏ nấu tôm", false, "🦐"], ["Khổ qua nhồi thịt", false, "🍖"], ["Đậu bắp xào tôm", false, "🦐"], ["Cà tím nướng mỡ hành", false, "🥗"],
  ["Rau muống xào tỏi, nước mắm", false, "🥗"],
  // mặn, tên không ghi thịt
  ["Má đùi nướng sốt mắm nhĩ", false, "🍗"], ["Cánh gà chiên nước mắm", false, "🍗"], ["Bún riêu cua", false, "🦐"], ["Bún riêu", false, "🦐"],
  ["Cơm chiên dương châu", false, "🍚"], ["Hủ tiếu Nam Vang", false, "🍜"], ["Phở tái", false, "🍜"], ["Phở", false, "🍜"],
  ["Cơm tấm bì chả", false, "🍖"], ["Bánh canh", false, "🍜"], ["Mì Quảng", false, "🍜"], ["Gỏi cuốn", false, "🍱"], ["Bánh cuốn", false, "🍱"],
  ["Canh chua", false, "🍱"], ["Cơm sườn", false, "🍖"], ["Cháo lòng", false, "🥣"], ["Bánh mì pate", false, "🥖"], ["Xôi mặn", false, "🍱"],
  // trứng
  ["Trứng chiên thịt bằm", false, "🍖"], ["Trứng gà ốp la", false, "🍳"], ["Hột vịt lộn xào me", false, "🍳"], ["Khổ qua xào trứng", false, "🍳"],
  ["Trứng cút kho", false, "🍳"],
  // khác
  ["Cơm gà xối mỡ", false, "🍗"], ["Bò kho bánh mì", false, "🥖"], ["Cơm trắng", true, "🍚"], ["Trà đào", true, "🧋"]
];
test("bảng món: chay / mặn, icon, thích món chay (edge case)", () => {
  const bad = [];
  for (const [name, veg, icon] of DISHES) {
    const s = normName(name);
    if (isVeg(s) !== veg) bad.push(`${name}: ${veg ? "phải là chay" : "phải là mặn"}`);
    if (dishIcon(name) !== icon) bad.push(`${name}: icon ${dishIcon(name)} ≠ ${icon}`);
    if (!veg && likeHit("Đậu hũ, rau, món chay", s)) bad.push(`${name}: món mặn không được tính là "thích món chay"`);
  }
  assert.deepEqual(bad, []);
});
test("người ăn chay / thích món chay không được gợi ý Đậu hũ nhồi thịt", () => {
  const menu = [{ id: "dh", name: "Đậu hũ nhồi thịt sốt cà", price: 40000 }, { id: "nam", name: "Nấm đùi gà xào cari sả ớt", price: 35000 }, { id: "ga", name: "Cơm gà xối mỡ", price: 45000 }];
  assert.equal(autoPick(menu, { likes: ["Đậu hũ, rau, món chay"] }, fixed)[0].id, "nam");
  assert.deepEqual(autoPick(menu, { avoid: ["Ăn chay"], autoCount: 3 }, fixed).map(i => i.id), ["nam"]);
  assert.deepEqual(autoPick(menu, { autoCount: 3, vegDays: ["Thứ 6"] }, fixed).length, 3, "autoPick không tự xét ngày");
  assert.deepEqual(autoPlan(menu, [{ uid: "a", p: { autoOn: true, autoCount: 3, vegDays: ["Thứ 6"] } }], new Set(), fixed, {}, "2026-12-11")[0].lines.map(i => i.id), ["nam"]);
});

test("ăn chay theo ngày âm tuỳ người (vegLunar), tháng thiếu thì ngày 30 tính vào 29", () => {
  assert.deepEqual(lunarInfo("2026-02-17"), { d: 1, len: 30 }); // tháng Giêng 2026 đủ
  assert.deepEqual(lunarInfo("2026-03-19"), { d: 1, len: 29 }); // tháng 2 âm 2026 thiếu
  const tuTrai = { vegLunar: [1, 14, 15, 30] };
  assert.ok(isVegDay(tuTrai, "2026-03-02") && isVegDay(tuTrai, "2026-03-03")); // 14, 15 tháng Giêng
  assert.ok(isVegDay(tuTrai, "2026-03-18"), "30 tháng Giêng (tháng đủ)");
  assert.ok(!isVegDay(tuTrai, "2026-03-17"), "29 của tháng đủ không phải ngày chay");
  assert.ok(isVegDay(tuTrai, "2026-04-16"), "tháng thiếu: ngày 29 (cuối tháng) thay cho ngày 30");
  assert.ok(!isVegDay({ vegLunar: [29] }, "2026-04-17"), "mùng 1 tháng sau không bị tính");
  assert.ok(isVegDay({ vegLunar: [29] }, "2026-04-16"));
  assert.ok(!isVegDay({ vegLunar: [8] }, "2026-03-03"));
  assert.ok(isVegDay({ vegLunar: [8] }, "2026-02-24")); // 8 tháng Giêng
  // thứ trong tuần + kiểu lưu cũ + "Không"
  assert.ok(isVegDay({ vegDays: ["Thứ 6"], vegLunar: [] }, "2026-12-11"));
  assert.ok(isVegDay({ vegDays: ["Mùng 1 âm lịch"] }, "2026-12-09"), "kiểu lưu cũ vẫn đọc được");
  assert.ok(!isVegDay({ vegDays: ["Không"], vegLunar: [] }, "2026-12-09"));
  assert.ok(!isVegDay({}, "2026-12-09") && !isVegDay(null, "2026-12-09") && !isVegDay({ vegLunar: [1] }, "sai-ngày"));
  assert.deepEqual(vegLunarOf({ vegLunar: [15, 1, 1, 0, 31, "x", 2.5], vegDays: ["Rằm (15 âm lịch)"] }), [1, 15], "lọc rác, bỏ trùng, sắp xếp");
  assert.equal(vegText({ vegLunar: [1, 15], vegDays: ["Thứ 6"] }), "ngày 1, 15 âm lịch, thứ 6");
  assert.equal(vegText({ vegDays: ["Không"] }), "");
  assert.deepEqual(VEG_PRESETS.find(([l]) => l === "Tứ trai")[1], [1, 14, 15, 30]);
  // cả tháng: đúng số ngày chay theo tứ trai (4 ngày, tháng thiếu vẫn đủ 4)
  for (const [start, len] of [["2026-02-17", 30], ["2026-03-19", 29]]) {
    let n = 0; const t0 = Date.parse(start + "T00:00:00Z");
    for (let i = 0; i < len; i++) if (isVegDay(tuTrai, new Date(t0 + i * 864e5).toISOString().slice(0, 10))) n++;
    assert.equal(n, 4, `tứ trai tháng bắt đầu ${start}`);
  }
});
