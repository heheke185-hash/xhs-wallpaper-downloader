const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { extractNote } = require("./parser.js");

test("真实页面快照可解析", () => {
  const p = path.join(__dirname, "fixtures", "note-snapshot.json");
  const map = JSON.parse(fs.readFileSync(p, "utf8"));
  const state = { note: { noteDetailMap: map } };
  const r = extractNote(state, null);
  assert.ok(r, "应能解析出笔记");
  assert.ok(r.items.length > 0, "应至少有一张图");
  assert.ok(r.items[0].imageUrl.startsWith("http"), "图片地址应是完整 URL");
});
