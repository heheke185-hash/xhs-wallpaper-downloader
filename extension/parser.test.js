const test = require("node:test");
const assert = require("node:assert/strict");
const { extractNote } = require("./parser.js");

const IMG = {
  urlDefault: "https://sns-img.example/img1",
  infoList: [{ imageScene: "CRD_WM_WEBP", url: "https://sns-img.example/wm1" }],
  livePhoto: false,
};
const LIVE = {
  urlDefault: "https://sns-img.example/img2",
  livePhoto: true,
  stream: {
    h264: [{ masterUrl: "https://sns-video.example/v2.mp4" }],
    h265: [{ masterUrl: "https://sns-video.example/v2h265.mp4" }],
  },
};

function state(noteId, note) {
  return { note: { noteDetailMap: { [noteId]: { note } } } };
}

test("多图笔记解析出全部图片", () => {
  const s = state("abc", {
    noteId: "abc",
    title: "壁纸 分享",
    imageList: [IMG, { ...IMG, urlDefault: "https://sns-img.example/img3" }],
  });
  const r = extractNote(s, "abc");
  assert.equal(r.noteId, "abc");
  assert.equal(r.title, "壁纸 分享");
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items[0], {
    index: 1,
    type: "image",
    imageUrl: "https://sns-img.example/img1",
    videoUrl: null,
  });
});

test("动态图片取 h264 视频地址", () => {
  const r = extractNote(state("abc", { noteId: "abc", title: "t", imageList: [LIVE] }), "abc");
  assert.equal(r.items[0].type, "live");
  assert.equal(r.items[0].videoUrl, "https://sns-video.example/v2.mp4");
});

test("urlDefault 缺失时回退 infoList", () => {
  const img = { infoList: [{ imageScene: "CRD_WM_WEBP", url: "https://sns-img.example/wm" }], livePhoto: false };
  const r = extractNote(state("abc", { noteId: "abc", title: "t", imageList: [img] }), "abc");
  assert.equal(r.items[0].imageUrl, "https://sns-img.example/wm");
});

test("标题缺失返回空字符串", () => {
  const r = extractNote(state("abc", { noteId: "abc", imageList: [IMG] }), "abc");
  assert.equal(r.title, "");
});

test("未指定 noteId 时取第一条有内容的笔记", () => {
  const r = extractNote(state("xyz", { noteId: "xyz", title: "t", imageList: [IMG] }), null);
  assert.equal(r.noteId, "xyz");
});

test("无数据返回 null", () => {
  assert.equal(extractNote({}, "abc"), null);
  assert.equal(extractNote(null, "abc"), null);
  assert.equal(extractNote(state("abc", { noteId: "abc", imageList: [] }), "abc"), null);
});

test("livePhoto 为真但无视频流时按静态图处理", () => {
  const img = { urlDefault: "https://sns-img.example/img9", livePhoto: true, stream: {} };
  const r = extractNote(state("abc", { noteId: "abc", title: "t", imageList: [img] }), "abc");
  assert.equal(r.items[0].type, "image");
  assert.equal(r.items[0].videoUrl, null);
});

test("h264 缺失时回退 h265 视频流", () => {
  const img = {
    urlDefault: "https://sns-img.example/img8",
    livePhoto: true,
    stream: { h265: [{ masterUrl: "https://sns-video.example/v8h265.mp4" }] },
  };
  const r = extractNote(state("abc", { noteId: "abc", title: "t", imageList: [img] }), "abc");
  assert.equal(r.items[0].type, "live");
  assert.equal(r.items[0].videoUrl, "https://sns-video.example/v8h265.mp4");
});
