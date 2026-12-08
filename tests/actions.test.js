const test = require("node:test");
const assert = require("node:assert/strict");
const X = require("../zminutes-actions");

test("extract reads the ACTION_ITEMS_JSON line and strips it from the recap", () => {
  const raw = '<h3>Overview</h3><p>Đổ bê tông thứ Sáu.</p>\nACTION_ITEMS_JSON: [{"title":"Kiểm tra cốt thép","owner":"Anh Đặng","due":"2026-12-10"},{"title":"Báo giá cẩu","owner":"","due":"next week"}]';
  const r = X.extract(raw);
  assert.equal(r.html, "<h3>Overview</h3><p>Đổ bê tông thứ Sáu.</p>");
  assert.deepEqual(r.items, [
    { title: "Kiểm tra cốt thép", owner: "Anh Đặng", due: "2026-12-10" },
    { title: "Báo giá cẩu", owner: "", due: "" },
  ]);
});

test("extract tolerates fences, prose, brackets in strings and other key names", () => {
  const raw = '<p>x</p>\n```json\n[{"task":"Gửi [bản vẽ] rev 2","assignee":"Lan","deadline":"12/1/2027"}]\n```';
  const r = X.extract(raw);
  assert.equal(r.html, "<p>x</p>");
  assert.deepEqual(r.items, [{ title: "Gửi [bản vẽ] rev 2", owner: "Lan", due: "2027-01-12" }]);
  assert.deepEqual(X.extract("<p>a</p>\nACTION_ITEMS_JSON: here you go: [] done").items, []);
});

test("garbage after the marker gives no items, no marker gives null", () => {
  assert.deepEqual(X.extract("<p>a</p>\nACTION_ITEMS_JSON: {oops").items, []);
  assert.equal(X.extract("<p>a</p>").items, null);
  assert.deepEqual(X.normalizeItems([{ title: "A" }, { title: " a " }, "B", null, { title: "" }]), [
    { title: "A", owner: "", due: "" }, { title: "B", owner: "", due: "" },
  ]);
  assert.equal(X.isoDate("2026-02-30"), "");
});

test("fromHtml falls back to the Action items section", () => {
  const html = "<h3>Decisions</h3><ul><li>Go</li></ul><h3>Action items</h3><ul><li>Order rebar — Minh (2026-12-11)</li><li>Lan: call the crane company</li><li>Clean site</li></ul><h3>Open questions</h3><ul><li>Budget?</li></ul>";
  assert.deepEqual(X.fromHtml(html), [
    { title: "Order rebar", owner: "Minh", due: "2026-12-11" },
    { title: "call the crane company", owner: "Lan", due: "" },
    { title: "Clean site", owner: "", due: "" },
  ]);
  assert.deepEqual(X.fromHtml("<h3>Action items</h3><p>None captured.</p>"), []);
  assert.deepEqual(X.fromHtml("<h3>Việc cần làm</h3><ul><li>Không có</li></ul>"), []);
});

test("fresh skips items that are already tasks; recap text and emails", () => {
  const items = [{ title: "Kiểm tra cốt thép" }, { title: "Gọi cẩu" }];
  assert.deepEqual(X.fresh(items, [{ title: "Kiem tra cot thep — Anh Đặng" }]).map((x) => x.title), ["Gọi cẩu"]);
  assert.equal(X.taskTitle({ title: "Gọi cẩu", owner: "Lan" }), "Gọi cẩu — Lan");
  const text = X.recapText({
    title: "Họp kho", when: "Dec 9",
    html: "<h3>Overview</h3><p>Ok &amp; good.</p><h3>Decisions</h3><ul><li>Go</li><li>Stop</li></ul>",
    tasks: [{ title: "Gọi cẩu", due: "2026-12-10", status: "in-progress" }, { title: "Done one", status: "done" }],
  });
  assert.equal(text, "Họp kho\nDec 9\n\nOVERVIEW\nOk & good.\n\nDECISIONS\n• Go\n• Stop\n\nTASKS\n☐ Gọi cẩu (2026-12-10)");
  assert.deepEqual(X.emails([{ name: "Lan <Lan@abc.vn>", role: "PM" }, { name: "Minh", role: "minh@x.com" }, { name: "Lan", role: "lan@abc.vn" }]), ["lan@abc.vn", "minh@x.com"]);
});
