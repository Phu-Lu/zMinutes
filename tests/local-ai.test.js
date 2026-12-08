const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../zminutes-local-ai");

test("model ids pick the f16 or f32 build and default to Gemma", () => {
  assert.equal(L.modelId("gemma-2-2b"), "gemma-2-2b-it-q4f16_1-MLC");
  assert.equal(L.modelId("qwen3.5-0.8b", false), "Qwen3.5-0.8B-q4f32_1-MLC");
  assert.equal(L.model("nope").key, L.DEFAULT);
});

test("stripThink drops reasoning and code fences", () => {
  assert.equal(L.stripThink("<think>hmm\nok</think>\n<h3>Overview</h3>"), "<h3>Overview</h3>");
  assert.equal(L.stripThink("<h3>A</h3><think>cut off"), "<h3>A</h3>");
  assert.equal(L.stripThink("```html\n<p>x</p>\n```"), "<p>x</p>");
});

test("chunkText keeps every character group and respects the size", () => {
  const text = Array.from({ length: 400 }, (_, i) => "Câu số " + i + ".").join(" ");
  const parts = L.chunkText(text, 500);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 500));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), text);
});

test("condense passes short prompts through and map-reduces long ones", async () => {
  const calls = [];
  const gen = async (p) => { calls.push(p); return "• note " + calls.length; };
  assert.equal(await L.condense("Summarize.\nMeeting data:\nshort", gen), "• note 1");
  calls.length = 0;
  const long = "Summarize as HTML.\nMeeting data:\n" + "x ".repeat(8000);
  const steps = [];
  const out = await L.condense(long, gen, { budget: 6000, chunk: 4500, onStep: (i, n) => steps.push(`${i}/${n}`) });
  assert.deepEqual(steps, ["1/4", "2/4", "3/4", "4/4"]);
  const final = calls.at(-1);
  assert.ok(final.startsWith("Summarize as HTML.\nMeeting data:\n(Condensed notes"), "final call keeps the instruction");
  assert.ok(final.includes("• note 4"));
  assert.equal(out, "• note 5");
});

test("condense refuses data it cannot split", async () => {
  await assert.rejects(L.condense("y".repeat(7000), async () => ""), /too long/);
});
