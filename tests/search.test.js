const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../zminutes-search");

test("fold ignores case and Vietnamese diacritics, including đ", () => {
  assert.equal(S.fold("Cuộc HỌP Đặng Thị Ánh"), "cuoc hop dang thi anh");
  assert.deepEqual(S.tokens("  Họp,  dự-án  "), ["hop", "du", "an"]);
  assert.deepEqual(S.tokens("   "), []);
});

test("rank requires every word, prefers title and recent items", () => {
  const now = Date.parse("2026-12-08T10:00:00Z");
  const day = 86400000;
  const items = [
    { id: "a", kind: "meeting", title: "Họp giao ban", meta: "", body: "Bàn về kho hàng", updated: now - 100 * day },
    { id: "b", kind: "note", title: "Ghi chú kho", meta: "", body: "Lịch họp tuần sau", updated: now - 1 * day },
    { id: "c", kind: "task", title: "Gửi báo giá", meta: "", body: "", updated: now },
    { id: "d", kind: "meeting", title: "Họp giao ban", meta: "", body: "", updated: now },
  ];
  const hop = S.rank(items, "hop", { now }).map((x) => x.id);
  assert.deepEqual(hop.slice(0, 2), ["d", "a"], "title matches outrank body matches, newer first");
  assert.ok(hop.includes("b") && !hop.includes("c"));
  assert.deepEqual(S.rank(items, "hop kho", { now }).map((x) => x.id).sort(), ["a", "b"], "all words must match somewhere");
  assert.deepEqual(S.rank(items, "khong co", { now }), []);
  assert.deepEqual(S.rank(items, "", { now }), []);
  assert.equal(S.rank(items, "hop", { now, limit: 1 }).length, 1);
});

test("snippet marks matches in the original accented text", () => {
  const text = "Đầu tiên là phần mở đầu. Sau đó chúng ta họp với đội kho để chốt lịch giao hàng.";
  const parts = S.snippet(text, "hop kho", 20);
  const marked = parts.filter((p) => p.mark).map((p) => p.text);
  assert.deepEqual(marked, ["họp", "kho"]);
  assert.equal(parts[0].text, "…", "window starts with an ellipsis when cut");
  assert.ok(parts.map((p) => p.text).join("").includes("họp với đội kho"));
  assert.deepEqual(S.snippet(text, "zzz"), []);
  assert.deepEqual(S.snippet("", "hop"), []);
});

test("stripHtml turns recap HTML into plain searchable text", () => {
  assert.equal(S.stripHtml("<h3>Tổng quan</h3><p>Kho&nbsp;&amp; vận chuyển</p>"), "Tổng quan Kho & vận chuyển");
});
