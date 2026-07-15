const test = require("node:test");
const assert = require("node:assert/strict");
const { safeStringify } = require("./injected.js");

test("循环引用不再抛错且保留正常数据", () => {
  const img = { urlDefault: "https://sns-img.example/a", livePhoto: false };
  const note = { noteId: "n1", title: "t", imageList: [img] };
  const entry = { note: note };
  const map = { n1: entry };
  const vueInternal = { dep: null };
  vueInternal.dep = { computed: vueInternal };
  note.__reactive = vueInternal;
  const out = safeStringify({ note: { noteDetailMap: map } });
  const parsed = JSON.parse(out);
  const got = parsed.note.noteDetailMap.n1.note;
  assert.equal(got.noteId, "n1");
  assert.equal(got.imageList[0].urlDefault, "https://sns-img.example/a");
  assert.equal(got.__reactive.dep.computed, null);
});

test("undefined 与函数被替换为 null", () => {
  const out = safeStringify({ a: undefined, b: function () {}, c: 1 });
  assert.deepEqual(JSON.parse(out), { a: null, b: null, c: 1 });
});

test("共享但非循环的引用被完整保留", () => {
  const shared = { noteId: "n1", title: "t", imageList: [{ urlDefault: "https://x/a" }] };
  const map = { a: { note: shared }, b: { note: shared } };
  const parsed = JSON.parse(safeStringify({ note: { noteDetailMap: map } }));
  assert.equal(parsed.note.noteDetailMap.a.note.imageList[0].urlDefault, "https://x/a");
  assert.equal(parsed.note.noteDetailMap.b.note.imageList[0].urlDefault, "https://x/a");
});
