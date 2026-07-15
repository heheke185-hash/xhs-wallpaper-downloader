const test = require("node:test");
const assert = require("node:assert/strict");
const { extractNote, longTokens, matchCurrentIndex } = require("./parser.js");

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

// --- longTokens & matchCurrentIndex tests ---

test("longTokens 提取长片段并忽略短片段与空 url", () => {
  const url = "https://sns-img-hw.xhscdn.com/pre/abc123!nd_dft_wgth_webp_3/abcdefghijklmnop.jpg?imageView2=1";
  const tokens = longTokens(url);
  // all returned tokens must be longer than 15 chars
  assert.ok(tokens.every(function (t) { return t.length > 15; }), "all tokens should be >15 chars");
  // the long segment "abcdefghijklmnop" (16 chars) should be included
  assert.ok(tokens.includes("abcdefghijklmnop"), "should include abcdefghijklmnop");
  // short segments like "abc123" (6 chars) should be excluded
  assert.ok(!tokens.includes("abc123"), "should exclude short segments like abc123");
  // empty url returns empty array
  assert.deepEqual(longTokens(""), []);
  assert.deepEqual(longTokens(null), []);
});

test("matchCurrentIndex 命中面积最大且 token 匹配的候选，返回对应 index", () => {
  const tokenPart = "abcdefghijklmnopqr"; // 18 chars > 15
  const items = [
    { index: 1, type: "image", imageUrl: "https://cdn.example/" + tokenPart + ".jpg", videoUrl: null },
    { index: 2, type: "image", imageUrl: "https://cdn.example/stuvwxyz01234567.jpg", videoUrl: null },
  ];
  const candidates = [
    { src: "https://page.example/thumb/" + tokenPart + "?w=200", area: 5000 },
    { src: "https://page.example/thumb/stuvwxyz01234567?w=200", area: 10000 },
  ];
  // largest area candidate matches item 2
  const idx = matchCurrentIndex(items, candidates);
  assert.equal(idx, 2);
});

test("面积最大的候选无匹配时回退到次大候选", () => {
  const tokenPart = "abcdefghijklmnopqr"; // 18 chars > 15
  const items = [
    { index: 1, type: "image", imageUrl: "https://cdn.example/" + tokenPart + ".jpg", videoUrl: null },
  ];
  const candidates = [
    { src: "https://page.example/unrelated/stuff/here?x=1", area: 10000 },
    { src: "https://page.example/thumb/" + tokenPart + "?w=200", area: 3000 },
  ];
  const idx = matchCurrentIndex(items, candidates);
  assert.equal(idx, 1);
});

test("动图候选用 videoUrl 的 token 也能命中", () => {
  const vidToken = "videotokenabcdefghijk"; // 21 chars > 15
  const items = [
    { index: 3, type: "live", imageUrl: "https://cdn.example/cover_abcdefghijklmnop.jpg", videoUrl: "https://vid.example/" + vidToken + ".mp4" },
  ];
  const candidates = [
    { src: "https://page.example/player/" + vidToken + "?t=0", area: 8000 },
  ];
  const idx = matchCurrentIndex(items, candidates);
  assert.equal(idx, 3);
});

test("imageList 含 null 项时跳过不报错", () => {
  const validImg = { urlDefault: "https://sns-img.example/img1", livePhoto: false };
  const validImg2 = { urlDefault: "https://sns-img.example/img2", livePhoto: false };
  const s = state("abc", { noteId: "abc", title: "t", imageList: [validImg, null, validImg2] });
  const r = extractNote(s, "abc");
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].imageUrl, "https://sns-img.example/img1");
  assert.equal(r.items[1].imageUrl, "https://sns-img.example/img2");
});

test("无任何匹配返回 0", () => {
  const items = [
    { index: 1, type: "image", imageUrl: "https://cdn.example/abcdefghijklmnopqr.jpg", videoUrl: null },
  ];
  const candidates = [
    { src: "https://page.example/completely/unrelated/image.jpg", area: 9000 },
  ];
  const idx = matchCurrentIndex(items, candidates);
  assert.equal(idx, 0);
});
