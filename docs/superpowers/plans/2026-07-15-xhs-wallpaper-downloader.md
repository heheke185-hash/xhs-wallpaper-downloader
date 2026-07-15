# 小红书壁纸下载器实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chrome 插件加本地小助手，一键下载小红书笔记原图和动态图片，低清图自动 AI 修复，动图转出 Live Photo，按笔记归档。

**Architecture:** Chrome 插件（MV3）在笔记页注入悬浮下载按钮，通过页面注入脚本读取 `window.__INITIAL_STATE__`，解析出原图和动图视频地址。插件直接与本地小助手（Python Flask，监听 127.0.0.1:23987）通信提交任务并轮询进度；小助手离线时降级为浏览器基础下载。小助手负责下载、格式转换、Real-ESRGAN 修复、Live Photo 转换和文件归档。

**Tech Stack:** Chrome Extension Manifest V3（原生 JS，无构建步骤）、Node 18+（仅开发期跑 JS 测试）、Python 3.10+、Flask、requests、Pillow、makelive、realesrgan-ncnn-vulkan 独立二进制、pytest。

## Global Constraints

- 运行环境：macOS 14 及以上，Chrome 最新稳定版，Python 3.10 及以上
- 小助手只监听 127.0.0.1，端口固定 23987
- 修复阈值：短边小于 1440 像素判定为低清；短边不小于 720 放大两倍，小于 720 放大四倍
- 保存根目录：`~/Pictures/小红书壁纸`，每篇笔记一个子文件夹，标题非法字符替换、截断到 50 字、空标题回退笔记编号
- 所有用户可见文案为中文，且不使用箭头、破折号、英文双引号、长括号解释
- 许可证 MIT；README 必须包含免责声明：仅供个人收藏欣赏使用，版权归原作者，请勿商用或二次传播
- Python 虚拟环境固定在 `helper/.venv`；JS 测试用 `node --test`，Python 测试用 pytest
- git 提交信息用中文，格式为 `类型: 描述`，类型取 功能、测试、文档、构建 之一

---

### Task 1: 仓库脚手架

**Files:**
- Create: `.gitignore`
- Create: `LICENSE`

**Interfaces:**
- Consumes: 无
- Produces: 仓库根目录结构约定，`extension/` 放插件，`helper/` 放小助手，后续任务全部遵守

- [ ] **Step 1: 写 .gitignore**

```gitignore
helper/.venv/
helper/bin/
__pycache__/
*.pyc
.DS_Store
```

- [ ] **Step 2: 写 MIT 许可证**

`LICENSE` 文件内容：

```text
MIT License

Copyright (c) 2026 xhs-wallpaper-downloader contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 3: 建目录并提交**

```bash
mkdir -p extension helper
git add .gitignore LICENSE
git commit -m "构建: 仓库脚手架与 MIT 许可证"
```

---

### Task 2: 笔记解析模块 parser.js

**Files:**
- Create: `extension/parser.js`
- Test: `extension/parser.test.js`

**Interfaces:**
- Consumes: 无
- Produces: `extractNote(state, noteId)`，输入页面状态对象和笔记编号，返回 `{noteId: string, title: string, items: Array<{index: number, type: "image"|"live", imageUrl: string, videoUrl: string|null}>}`，解析不到返回 `null`。浏览器环境挂在全局 `XHSParser` 上，Node 环境走 `module.exports`。index 从 1 开始。

- [ ] **Step 1: 确认 Node 可用**

```bash
node --version || brew install node
```

Expected: 输出 v18 以上版本号。

- [ ] **Step 2: 写失败的测试**

`extension/parser.test.js`：

```js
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
```

- [ ] **Step 3: 跑测试确认失败**

Run: `node --test extension/`
Expected: FAIL，Cannot find module './parser.js'

- [ ] **Step 4: 写实现**

`extension/parser.js`：

```js
(function (root) {
  function pickBestImageUrl(image) {
    if (image.urlDefault) return image.urlDefault;
    const info = Array.isArray(image.infoList) ? image.infoList : [];
    const wm = info.find(function (i) { return i && i.imageScene === "CRD_WM_WEBP" && i.url; });
    if (wm) return wm.url;
    if (info.length > 0 && info[0].url) return info[0].url;
    return image.url || null;
  }

  function pickBestVideoUrl(image) {
    const stream = image.stream || {};
    const codecs = ["h264", "h265", "av1"];
    for (let i = 0; i < codecs.length; i++) {
      const list = stream[codecs[i]];
      if (Array.isArray(list) && list.length > 0 && list[0] && list[0].masterUrl) {
        return list[0].masterUrl;
      }
    }
    return null;
  }

  function extractNote(state, noteId) {
    const map = state && state.note && state.note.noteDetailMap;
    if (!map) return null;
    let entry = noteId ? map[noteId] : null;
    if (!entry || !entry.note) {
      entry = Object.values(map).find(function (e) {
        return e && e.note && Array.isArray(e.note.imageList) && e.note.imageList.length > 0;
      });
    }
    const note = entry && entry.note;
    if (!note || !Array.isArray(note.imageList) || note.imageList.length === 0) return null;
    const items = note.imageList
      .map(function (img, i) {
        const videoUrl = img.livePhoto ? pickBestVideoUrl(img) : null;
        return {
          index: i + 1,
          type: videoUrl ? "live" : "image",
          imageUrl: pickBestImageUrl(img),
          videoUrl: videoUrl,
        };
      })
      .filter(function (it) { return !!it.imageUrl; });
    if (items.length === 0) return null;
    return {
      noteId: note.noteId || noteId || "",
      title: (note.title || "").trim(),
      items: items,
    };
  }

  const api = { extractNote: extractNote, pickBestImageUrl: pickBestImageUrl, pickBestVideoUrl: pickBestVideoUrl };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.XHSParser = api;
  }
})(typeof self !== "undefined" ? self : this);
```

- [ ] **Step 5: 跑测试确认通过**

Run: `node --test extension/`
Expected: 6 个测试全部 PASS

- [ ] **Step 6: 提交**

```bash
git add extension/parser.js extension/parser.test.js
git commit -m "功能: 笔记解析模块，提取原图和动图视频地址"
```

---

### Task 3: 插件骨架与下载按钮

**Files:**
- Create: `extension/manifest.json`
- Create: `extension/styles.css`
- Create: `extension/injected.js`
- Create: `extension/content.js`

**Interfaces:**
- Consumes: Task 2 的 `XHSParser.extractNote(state, noteId)`
- Produces: 页面事件协议，content 派发 `xhs-state-request`，injected 回应 `xhs-state` 事件，detail 为 JSON 字符串。content.js 的 `setStatus(text, restoreMs)`、`parseCurrentNote()`、`onClick()` 供后续任务改写。本任务的 onClick 只把解析结果打印到控制台。

- [ ] **Step 1: 写 manifest.json**

```json
{
  "manifest_version": 3,
  "name": "小红书壁纸下载器",
  "version": "0.1.0",
  "description": "一键下载小红书笔记的原图和动态图片，支持 AI 修复和 Live Photo 转换",
  "permissions": ["downloads"],
  "background": { "service_worker": "background.js" },
  "content_scripts": [
    {
      "matches": ["https://www.xiaohongshu.com/*"],
      "js": ["parser.js", "content.js"],
      "css": ["styles.css"],
      "run_at": "document_idle"
    }
  ],
  "web_accessible_resources": [
    { "resources": ["injected.js"], "matches": ["https://www.xiaohongshu.com/*"] }
  ]
}
```

注意 manifest 引用了 background.js，本任务先创建一个空文件占位，Task 4 填内容：

```bash
touch extension/background.js
```

- [ ] **Step 2: 写按钮样式**

`extension/styles.css`：

```css
.xhs-dl-btn {
  position: fixed;
  right: 24px;
  bottom: 96px;
  z-index: 99999;
  padding: 10px 16px;
  border: none;
  border-radius: 20px;
  background: rgba(255, 36, 66, 0.85);
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
.xhs-dl-btn:hover {
  background: rgba(255, 36, 66, 1);
}
```

- [ ] **Step 3: 写页面注入脚本**

`extension/injected.js`，运行在页面主世界，负责把 `window.__INITIAL_STATE__` 序列化后用事件传给内容脚本：

```js
(function () {
  function send() {
    let payload = null;
    try {
      const state = window.__INITIAL_STATE__;
      if (state) {
        payload = JSON.stringify(state, function (k, v) {
          return v === undefined ? null : v;
        });
      }
    } catch (e) {
      payload = null;
    }
    window.dispatchEvent(new CustomEvent("xhs-state", { detail: payload }));
  }
  window.addEventListener("xhs-state-request", send);
})();
```

- [ ] **Step 4: 写内容脚本**

`extension/content.js`：

```js
const NOTE_URL_RE = /\/(?:explore|discovery\/item)\/([0-9a-zA-Z]+)/;
const BTN_ID = "xhs-dl-btn";
let statusTimer = null;
let injectedReady = false;

function currentNoteId() {
  const m = location.href.match(NOTE_URL_RE);
  return m ? m[1] : null;
}

function ensureButton() {
  if (document.getElementById(BTN_ID)) return;
  const btn = document.createElement("button");
  btn.id = BTN_ID;
  btn.className = "xhs-dl-btn";
  btn.textContent = "下载壁纸";
  btn.addEventListener("click", onClick);
  document.body.appendChild(btn);
}

function removeButton() {
  const btn = document.getElementById(BTN_ID);
  if (btn) btn.remove();
}

function setStatus(text, restoreMs) {
  const btn = document.getElementById(BTN_ID);
  if (!btn) return;
  btn.textContent = text;
  clearTimeout(statusTimer);
  if (restoreMs) {
    statusTimer = setTimeout(function () {
      btn.textContent = "下载壁纸";
    }, restoreMs);
  }
}

function ensureInjected() {
  if (injectedReady) return;
  const s = document.createElement("script");
  s.src = chrome.runtime.getURL("injected.js");
  s.onload = function () { s.remove(); };
  (document.head || document.documentElement).appendChild(s);
  injectedReady = true;
}

function requestState() {
  return new Promise(function (resolve) {
    const timer = setTimeout(function () {
      cleanup();
      resolve(null);
    }, 2000);
    function onState(e) {
      cleanup();
      try {
        resolve(e.detail ? JSON.parse(e.detail) : null);
      } catch (err) {
        resolve(null);
      }
    }
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("xhs-state", onState);
    }
    window.addEventListener("xhs-state", onState);
    window.dispatchEvent(new CustomEvent("xhs-state-request"));
  });
}

async function parseCurrentNote() {
  ensureInjected();
  await new Promise(function (r) { setTimeout(r, 50); });
  const state = await requestState();
  if (!state) return null;
  return XHSParser.extractNote(state, currentNoteId());
}

async function onClick() {
  setStatus("解析中");
  const note = await parseCurrentNote();
  if (!note) {
    setStatus("解析失败，请刷新页面重试", 4000);
    return;
  }
  console.log("[小红书壁纸下载器] 解析结果", note);
  setStatus("解析到 " + note.items.length + " 张图", 4000);
}

setInterval(function () {
  if (currentNoteId()) {
    ensureButton();
  } else {
    removeButton();
  }
}, 600);
```

- [ ] **Step 5: 手动验证**

1. 打开 Chrome，地址栏进入 `chrome://extensions`，右上角开启开发者模式
2. 点击加载已解压的扩展程序，选择仓库的 `extension` 文件夹
3. 打开 `https://www.xiaohongshu.com`，登录后点开任意一篇图片笔记

Expected: 右下角出现红色的下载壁纸按钮；回到首页信息流按钮消失；在笔记页点击按钮，按钮短暂显示解析到 N 张图，开发者工具 Console 里能看到解析结果对象，包含 title 和 items，每项有 imageUrl。若显示解析失败，在 Console 手动检查 `window.__INITIAL_STATE__.note.noteDetailMap` 的实际结构，相应修正 parser.js 并同步修测试。

- [ ] **Step 6: 提交**

```bash
git add extension/
git commit -m "功能: 插件骨架，笔记页悬浮下载按钮与状态读取"
```

---

### Task 4: 基础下载模式

**Files:**
- Modify: `extension/background.js`（Task 3 创建的空文件）
- Modify: `extension/content.js`（替换 onClick，追加消息监听）

**Interfaces:**
- Consumes: Task 2 的 note 对象结构
- Produces: 消息协议。content 发 `{kind: "XHS_BASIC_DOWNLOAD", note}` 给 background；background 用 `chrome.tabs.sendMessage` 回 `{kind: "XHS_RESULT", text: string}`。Task 11 沿用同一协议做降级。

- [ ] **Step 1: 写 background.js**

全文替换 `extension/background.js`：

```js
function sanitizeSegment(name) {
  const cleaned = (name || "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50)
    .trim();
  return cleaned;
}

chrome.runtime.onMessage.addListener(function (msg, sender) {
  if (msg.kind !== "XHS_BASIC_DOWNLOAD") return;
  const note = msg.note;
  const folder = "小红书壁纸/" + (sanitizeSegment(note.title) || note.noteId || "未命名笔记");
  let count = 0;
  for (const item of note.items) {
    const n = String(item.index).padStart(2, "0");
    chrome.downloads.download({ url: item.imageUrl, filename: folder + "/" + n + ".webp" });
    count += 1;
    if (item.videoUrl) {
      chrome.downloads.download({ url: item.videoUrl, filename: folder + "/" + n + "_动图.mp4" });
      count += 1;
    }
  }
  const tabId = sender.tab && sender.tab.id;
  if (tabId != null) {
    chrome.tabs
      .sendMessage(tabId, { kind: "XHS_RESULT", text: "基础模式，已开始下载 " + count + " 个文件" })
      .catch(function () {});
  }
});
```

- [ ] **Step 2: 改 content.js**

把 Task 3 中的 `onClick` 整个替换为：

```js
async function onClick() {
  setStatus("解析中");
  const note = await parseCurrentNote();
  if (!note) {
    setStatus("解析失败，请刷新页面重试", 4000);
    return;
  }
  chrome.runtime.sendMessage({ kind: "XHS_BASIC_DOWNLOAD", note: note });
  setStatus("已交给浏览器下载", 4000);
}
```

在文件末尾 `setInterval` 之前追加消息监听：

```js
chrome.runtime.onMessage.addListener(function (msg) {
  if (msg.kind === "XHS_RESULT") setStatus(msg.text, 6000);
});
```

- [ ] **Step 3: 手动验证**

1. `chrome://extensions` 里点击本插件的刷新图标
2. 打开一篇多图笔记，点下载壁纸按钮

Expected: 按钮显示基础模式已开始下载 N 个文件；`~/Downloads/小红书壁纸/笔记标题/` 出现 01.webp、02.webp 等文件，双击能正常打开显示原图；如果笔记含动态图片，同时有 NN_动图.mp4 且能播放。

- [ ] **Step 4: 提交**

```bash
git add extension/background.js extension/content.js
git commit -m "功能: 基础下载模式，无小助手时直接存浏览器下载目录"
```

---

### Task 5: 小助手环境与命名模块 naming.py

**Files:**
- Create: `helper/requirements.txt`
- Create: `helper/requirements-dev.txt`
- Create: `helper/naming.py`
- Create: `helper/tests/conftest.py`
- Test: `helper/tests/test_naming.py`

**Interfaces:**
- Consumes: 无
- Produces: `safe_title(title: str, note_id: str) -> str` 清洗标题；`target_dir(base, title, note_id) -> pathlib.Path` 创建并返回本次笔记的目标文件夹，重名时追加 `_2`、`_3` 后缀。

- [ ] **Step 1: 建虚拟环境**

`helper/requirements.txt`：

```text
flask>=3.0
requests>=2.31
pillow>=10.0
makelive>=0.5
```

`helper/requirements-dev.txt`：

```text
-r requirements.txt
pytest>=8.0
```

```bash
python3 --version
cd helper
python3 -m venv .venv
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements-dev.txt -q
```

Expected: Python 3.10 以上；安装无报错。

- [ ] **Step 2: 写测试目录配置**

`helper/tests/conftest.py`：

```python
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
```

- [ ] **Step 3: 写失败的测试**

`helper/tests/test_naming.py`：

```python
import naming


def test_safe_title_replaces_illegal_chars():
    assert naming.safe_title('壁纸/分享:第 1 期', 'id1') == '壁纸 分享 第 1 期'


def test_safe_title_truncates_to_50():
    assert len(naming.safe_title('长' * 80, 'id1')) == 50


def test_safe_title_empty_falls_back():
    assert naming.safe_title('', 'id1') == 'id1'
    assert naming.safe_title('   ', '') == '未命名笔记'


def test_target_dir_creates_and_dedups(tmp_path):
    d1 = naming.target_dir(tmp_path, '壁纸', 'id1')
    d2 = naming.target_dir(tmp_path, '壁纸', 'id1')
    assert d1.exists() and d2.exists()
    assert d1.name == '壁纸'
    assert d2.name == '壁纸_2'
```

- [ ] **Step 4: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_naming.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'naming'

- [ ] **Step 5: 写实现**

`helper/naming.py`：

```python
import re
from pathlib import Path

ILLEGAL = re.compile(r'[\\/:*?"<>|\r\n\t]')


def safe_title(title, note_id):
    cleaned = ILLEGAL.sub(' ', title or '')
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()[:50].strip()
    return cleaned or (note_id or '未命名笔记')


def target_dir(base, title, note_id):
    d = Path(base) / safe_title(title, note_id)
    candidate = d
    n = 1
    while candidate.exists():
        n += 1
        candidate = d.with_name(f'{d.name}_{n}')
    candidate.mkdir(parents=True)
    return candidate
```

- [ ] **Step 6: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/test_naming.py -v`
Expected: 4 个测试全部 PASS

- [ ] **Step 7: 提交**

```bash
git add helper/requirements.txt helper/requirements-dev.txt helper/naming.py helper/tests/
git commit -m "功能: 小助手环境与笔记文件夹命名模块"
```

---

### Task 6: 下载模块 downloader.py

**Files:**
- Create: `helper/downloader.py`
- Test: `helper/tests/test_downloader.py`

**Interfaces:**
- Consumes: 无
- Produces: `download_file(url: str, dest, retries: int = 1) -> pathlib.Path` 带重试的下载，失败抛 `DownloadError`；`to_png(src) -> pathlib.Path` 把任意 Pillow 可读图片转成同名 PNG 并删除源文件，源文件已是 .png 时原样返回。

- [ ] **Step 1: 写失败的测试**

`helper/tests/test_downloader.py`：

```python
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import pytest
from PIL import Image

import downloader


@pytest.fixture
def file_server(tmp_path):
    handler = partial(SimpleHTTPRequestHandler, directory=str(tmp_path))
    srv = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield tmp_path, f'http://127.0.0.1:{srv.server_address[1]}'
    srv.shutdown()


def test_download_file(file_server, tmp_path):
    src_dir, base = file_server
    (src_dir / 'a.bin').write_bytes(b'hello')
    dest = downloader.download_file(f'{base}/a.bin', tmp_path / 'out' / 'a.bin')
    assert dest.read_bytes() == b'hello'


def test_download_file_raises_after_retry(file_server, tmp_path):
    _, base = file_server
    with pytest.raises(downloader.DownloadError):
        downloader.download_file(f'{base}/missing.bin', tmp_path / 'b.bin')


def test_to_png_converts_webp(tmp_path):
    src = tmp_path / 'img.tmp'
    Image.new('RGB', (10, 10), 'blue').save(src, 'WEBP')
    dest = downloader.to_png(src)
    assert dest.name == 'img.png'
    assert not src.exists()
    with Image.open(dest) as im:
        assert im.format == 'PNG'


def test_to_png_keeps_png(tmp_path):
    src = tmp_path / 'img.png'
    Image.new('RGB', (10, 10)).save(src, 'PNG')
    assert downloader.to_png(src) == src
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_downloader.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'downloader'

- [ ] **Step 3: 写实现**

`helper/downloader.py`：

```python
from pathlib import Path

import requests
from PIL import Image

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Referer': 'https://www.xiaohongshu.com/',
}


class DownloadError(Exception):
    pass


def download_file(url, dest, retries=1):
    dest = Path(dest)
    last = None
    for _ in range(retries + 1):
        try:
            with requests.get(url, headers=HEADERS, timeout=30, stream=True) as r:
                r.raise_for_status()
                dest.parent.mkdir(parents=True, exist_ok=True)
                with open(dest, 'wb') as f:
                    for chunk in r.iter_content(65536):
                        f.write(chunk)
            return dest
        except Exception as e:
            last = e
    raise DownloadError(f'{url}: {last}')


def to_png(src):
    src = Path(src)
    if src.suffix.lower() == '.png':
        return src
    dest = src.with_suffix('.png')
    with Image.open(src) as im:
        out = im if im.mode in ('RGB', 'RGBA') else im.convert('RGB')
        out.save(dest, 'PNG')
    src.unlink()
    return dest
```

- [ ] **Step 4: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/test_downloader.py -v`
Expected: 4 个测试全部 PASS

- [ ] **Step 5: 提交**

```bash
git add helper/downloader.py helper/tests/test_downloader.py
git commit -m "功能: 带重试的下载模块与 PNG 转换"
```

---

### Task 7: 修复模块 enhance.py

**Files:**
- Create: `helper/enhance.py`
- Test: `helper/tests/test_enhance.py`

**Interfaces:**
- Consumes: 无
- Produces: `choose_scale(width: int, height: int) -> int` 返回 0、2 或 4，0 表示不需要修复；`enhance_image(src, scale, bin_dir=BIN_DIR) -> pathlib.Path` 生成 `<原名>_修复.png`，引擎缺失或失败抛 `EnhanceUnavailable`。真实引擎是 `helper/bin/realesrgan-ncnn-vulkan`，由 Task 12 的安装脚本下载，运行时固定用 4 倍模型，2 倍需求靠 Pillow 把结果缩小一半实现。

- [ ] **Step 1: 写失败的测试**

`helper/tests/test_enhance.py`：

```python
import stat

import pytest
from PIL import Image

import enhance


def test_choose_scale():
    assert enhance.choose_scale(2000, 1500) == 0
    assert enhance.choose_scale(1440, 2000) == 0
    assert enhance.choose_scale(1439, 2000) == 2
    assert enhance.choose_scale(720, 1280) == 2
    assert enhance.choose_scale(719, 1000) == 4


FAKE = '''#!/bin/sh
while [ $# -gt 0 ]; do
  case $1 in
    -i) IN=$2; shift 2;;
    -o) OUT=$2; shift 2;;
    *) shift;;
  esac
done
cp "$IN" "$OUT"
'''


@pytest.fixture
def fake_bin(tmp_path):
    bin_dir = tmp_path / 'bin'
    (bin_dir / 'models').mkdir(parents=True)
    exe = bin_dir / 'realesrgan-ncnn-vulkan'
    exe.write_text(FAKE)
    exe.chmod(exe.stat().st_mode | stat.S_IEXEC)
    return bin_dir


def test_enhance_missing_binary(tmp_path):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 100)).save(src)
    with pytest.raises(enhance.EnhanceUnavailable):
        enhance.enhance_image(src, 4, bin_dir=tmp_path / 'nowhere')


def test_enhance_scale4_wiring(tmp_path, fake_bin):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 80)).save(src)
    out = enhance.enhance_image(src, 4, bin_dir=fake_bin)
    assert out.name == 'a_修复.png'
    with Image.open(out) as im:
        assert (im.width, im.height) == (100, 80)


def test_enhance_scale2_halves_output(tmp_path, fake_bin):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 80)).save(src)
    out = enhance.enhance_image(src, 2, bin_dir=fake_bin)
    with Image.open(out) as im:
        assert (im.width, im.height) == (50, 40)
```

假引擎只是把输入复制成输出，用来验证接线；scale 为 2 时实现应把引擎输出缩小一半，所以 100x80 变 50x40。

- [ ] **Step 2: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_enhance.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'enhance'

- [ ] **Step 3: 写实现**

`helper/enhance.py`：

```python
import subprocess
from pathlib import Path

from PIL import Image

THRESHOLD = 1440
BIN_DIR = Path(__file__).parent / 'bin'


class EnhanceUnavailable(Exception):
    pass


def choose_scale(width, height):
    short = min(width, height)
    if short >= THRESHOLD:
        return 0
    return 2 if short >= 720 else 4


def enhance_image(src, scale, bin_dir=BIN_DIR):
    src = Path(src)
    bin_dir = Path(bin_dir)
    exe = bin_dir / 'realesrgan-ncnn-vulkan'
    if not exe.exists():
        raise EnhanceUnavailable('未安装修复引擎，请运行 install.sh')
    out = src.with_name(f'{src.stem}_修复.png')
    cmd = [
        str(exe),
        '-i', str(src),
        '-o', str(out),
        '-n', 'realesrgan-x4plus',
        '-s', '4',
        '-m', str(bin_dir / 'models'),
    ]
    proc = subprocess.run(cmd, capture_output=True, timeout=600)
    if proc.returncode != 0 or not out.exists():
        raise EnhanceUnavailable(proc.stderr.decode(errors='ignore')[-200:] or '引擎执行失败')
    if scale == 2:
        with Image.open(out) as im:
            resized = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
            resized.save(out, 'PNG')
    return out
```

- [ ] **Step 4: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/test_enhance.py -v`
Expected: 4 个测试全部 PASS

- [ ] **Step 5: 提交**

```bash
git add helper/enhance.py helper/tests/test_enhance.py
git commit -m "功能: 清晰度判定与 Real-ESRGAN 修复封装"
```

---

### Task 8: Live Photo 模块 livephoto.py

**Files:**
- Create: `helper/livephoto.py`
- Test: `helper/tests/test_livephoto.py`

**Interfaces:**
- Consumes: 无
- Produces: `make_live_pair(cover_png, video_mp4, dest_stem) -> tuple[pathlib.Path, pathlib.Path]`，产出 `<dest_stem>.jpg` 和 `<dest_stem>.mov` 配对文件并写入苹果实况照片元数据，返回两个路径。依赖 makelive 库，仅 macOS 可用。

- [ ] **Step 1: 写失败的测试**

`helper/tests/test_livephoto.py`：

```python
import sys
import types

from PIL import Image

import livephoto


def test_make_live_pair(tmp_path, monkeypatch):
    calls = []
    fake = types.SimpleNamespace(make_live_photo=lambda img, vid: calls.append((img, vid)))
    monkeypatch.setitem(sys.modules, 'makelive', fake)
    cover = tmp_path / 'cover.png'
    Image.new('RGB', (10, 10)).save(cover)
    video = tmp_path / 'v.mp4'
    video.write_bytes(b'vid')
    jpg, mov = livephoto.make_live_pair(cover, video, tmp_path / '01_LivePhoto')
    assert jpg.name == '01_LivePhoto.jpg' and jpg.exists()
    assert mov.name == '01_LivePhoto.mov' and mov.read_bytes() == b'vid'
    assert calls == [(str(jpg), str(mov))]
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_livephoto.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'livephoto'

- [ ] **Step 3: 写实现**

`helper/livephoto.py`：

```python
import shutil
from pathlib import Path

from PIL import Image


def make_live_pair(cover_png, video_mp4, dest_stem):
    from makelive import make_live_photo

    cover_png = Path(cover_png)
    video_mp4 = Path(video_mp4)
    dest_stem = Path(dest_stem)
    jpg = dest_stem.with_suffix('.jpg')
    mov = dest_stem.with_suffix('.mov')
    with Image.open(cover_png) as im:
        im.convert('RGB').save(jpg, 'JPEG', quality=95)
    shutil.copyfile(video_mp4, mov)
    make_live_photo(str(jpg), str(mov))
    return jpg, mov
```

makelive 的导入放在函数内部，这样没装 makelive 的环境（比如 CI 或 Windows）导入本模块不报错，只有真正转换时才需要它。

- [ ] **Step 4: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/test_livephoto.py -v`
Expected: 1 个测试 PASS

- [ ] **Step 5: 提交**

```bash
git add helper/livephoto.py helper/tests/test_livephoto.py
git commit -m "功能: Live Photo 配对文件转换封装"
```

---

### Task 9: 处理流水线 pipeline.py

**Files:**
- Create: `helper/pipeline.py`
- Test: `helper/tests/test_pipeline.py`

**Interfaces:**
- Consumes: `naming.target_dir`、`downloader.download_file`、`downloader.to_png`、`enhance.choose_scale`、`enhance.enhance_image`、`enhance.EnhanceUnavailable`、`livephoto.make_live_pair`
- Produces: `process_task(note: dict, state: dict, base_dir=None) -> None`，note 是插件提交的 `{noteId, title, items}`，state 是共享进度字典 `{status, done, total, results, folder}`，函数就地更新它。results 每项为 `{index, type, ok, files: list[str], error: str}`。`BASE_DIR` 常量为 `~/Pictures/小红书壁纸`。单项失败不中断其余项。

- [ ] **Step 1: 写失败的测试**

`helper/tests/test_pipeline.py`：

```python
from pathlib import Path

import pytest
from PIL import Image

import enhance
import pipeline


def write_png(path, w=2000, h=2000):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (w, h), 'red').save(path, 'PNG')
    return path


def make_state(total):
    return {'status': 'running', 'done': 0, 'total': total, 'results': [], 'folder': ''}


def item(index, video=False):
    return {
        'index': index,
        'type': 'live' if video else 'image',
        'imageUrl': f'http://img/{index}',
        'videoUrl': f'http://video/{index}' if video else None,
    }


@pytest.fixture
def fakes(monkeypatch):
    def fake_download(url, dest, retries=1):
        dest = Path(dest)
        if url.startswith('http://img/'):
            write_png(dest)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(b'fake video')
        return dest

    def fake_to_png(src):
        src = Path(src)
        dest = src.with_suffix('.png')
        if dest != src:
            src.rename(dest)
        return dest

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download)
    monkeypatch.setattr(pipeline.downloader, 'to_png', fake_to_png)


def test_static_hd_image(tmp_path, fakes):
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': '壁纸', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['status'] == 'done'
    assert state['done'] == 1
    assert state['folder'].endswith('壁纸')
    assert state['results'][0]['ok'] is True
    assert state['results'][0]['files'] == ['01.png']
    assert (Path(state['folder']) / '01.png').exists()


def test_low_res_image_enhanced(tmp_path, fakes, monkeypatch):
    def fake_download_small(url, dest, retries=1):
        return write_png(dest, 800, 600)

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download_small)

    def fake_enhance(src, scale, bin_dir=None):
        src = Path(src)
        out = src.with_name(f'{src.stem}_修复.png')
        write_png(out)
        return out

    monkeypatch.setattr(pipeline.enhance, 'enhance_image', fake_enhance)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['results'][0]['files'] == ['01_修复.png', '01_原始.png']


def test_enhance_unavailable_keeps_original(tmp_path, fakes, monkeypatch):
    def fake_download_small(url, dest, retries=1):
        return write_png(dest, 800, 600)

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download_small)

    def broken_enhance(src, scale, bin_dir=None):
        raise enhance.EnhanceUnavailable('no engine')

    monkeypatch.setattr(pipeline.enhance, 'enhance_image', broken_enhance)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['results'][0]['ok'] is True
    assert state['results'][0]['files'] == ['01.png']
    assert 'AI 修复未执行' in state['results'][0]['error']


def test_live_photo_item(tmp_path, fakes, monkeypatch):
    def fake_pair(cover, video, stem):
        stem = Path(stem)
        jpg, mov = stem.with_suffix('.jpg'), stem.with_suffix('.mov')
        jpg.write_bytes(b'j')
        mov.write_bytes(b'm')
        return jpg, mov

    monkeypatch.setattr(pipeline.livephoto, 'make_live_pair', fake_pair)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1, video=True)]}, state, base_dir=tmp_path)
    assert state['results'][0]['files'] == ['01.png', '01_动图.mp4', '01_LivePhoto.jpg', '01_LivePhoto.mov']


def test_live_photo_failure_keeps_video(tmp_path, fakes, monkeypatch):
    def broken_pair(cover, video, stem):
        raise RuntimeError('boom')

    monkeypatch.setattr(pipeline.livephoto, 'make_live_pair', broken_pair)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1, video=True)]}, state, base_dir=tmp_path)
    assert state['results'][0]['ok'] is True
    assert '01_动图.mp4' in state['results'][0]['files']
    assert 'Live Photo 转换失败' in state['results'][0]['error']


def test_one_failure_does_not_stop_others(tmp_path, fakes, monkeypatch):
    import downloader as dl

    def flaky_download(url, dest, retries=1):
        if url == 'http://img/2':
            raise dl.DownloadError('gone')
        return write_png(dest)

    monkeypatch.setattr(pipeline.downloader, 'download_file', flaky_download)
    state = make_state(3)
    pipeline.process_task(
        {'noteId': 'n1', 'title': 't', 'items': [item(1), item(2), item(3)]}, state, base_dir=tmp_path
    )
    assert state['status'] == 'done'
    assert [r['ok'] for r in state['results']] == [True, False, True]
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_pipeline.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'pipeline'

- [ ] **Step 3: 写实现**

`helper/pipeline.py`：

```python
from pathlib import Path

from PIL import Image

import downloader
import enhance
import livephoto
import naming

BASE_DIR = Path.home() / 'Pictures' / '小红书壁纸'


def process_task(note, state, base_dir=None):
    base = Path(base_dir) if base_dir else BASE_DIR
    try:
        folder = naming.target_dir(base, note.get('title', ''), note.get('noteId', ''))
        state['folder'] = str(folder)
    except Exception as e:
        state['results'].append(
            {'index': 0, 'type': 'task', 'ok': False, 'files': [], 'error': f'无法创建目录: {e}'}
        )
        state['status'] = 'done'
        return
    for item in note.get('items', []):
        result = {
            'index': item.get('index', 0),
            'type': item.get('type', 'image'),
            'ok': False,
            'files': [],
            'error': '',
        }
        try:
            files, notes = process_item(item, folder)
            result['ok'] = True
            result['files'] = files
            result['error'] = '；'.join(notes)
        except Exception as e:
            result['error'] = str(e)[:200]
        state['results'].append(result)
        state['done'] += 1
    state['status'] = 'done'


def process_item(item, folder):
    n = f"{int(item['index']):02d}"
    files, notes = [], []
    raw = downloader.download_file(item['imageUrl'], folder / f'{n}.tmp')
    png = downloader.to_png(raw)
    with Image.open(png) as im:
        scale = enhance.choose_scale(im.width, im.height)
    cover = png
    if scale:
        try:
            fixed = enhance.enhance_image(png, scale)
            png = png.rename(png.with_name(f'{n}_原始.png'))
            cover = fixed
            files += [fixed.name, png.name]
        except enhance.EnhanceUnavailable as e:
            notes.append(f'AI 修复未执行: {e}')
            files.append(png.name)
    else:
        files.append(png.name)
    if item.get('videoUrl'):
        mp4 = downloader.download_file(item['videoUrl'], folder / f'{n}_动图.mp4')
        files.append(mp4.name)
        try:
            jpg, mov = livephoto.make_live_pair(cover, mp4, folder / f'{n}_LivePhoto')
            files += [jpg.name, mov.name]
        except Exception as e:
            notes.append(f'Live Photo 转换失败: {e}')
    return files, notes
```

- [ ] **Step 4: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/ -v`
Expected: 全部测试 PASS，包括之前任务的

- [ ] **Step 5: 提交**

```bash
git add helper/pipeline.py helper/tests/test_pipeline.py
git commit -m "功能: 下载修复归档流水线"
```

---

### Task 10: 本地服务 server.py

**Files:**
- Create: `helper/server.py`
- Test: `helper/tests/test_server.py`

**Interfaces:**
- Consumes: `pipeline.process_task(note, state, base_dir=None)`
- Produces: HTTP 接口。`GET /health` 返回 `{"status": "ok", "version": "0.1.0"}`；`POST /task` 接收 note JSON，返回 `{"taskId": string}`，处理在后台线程执行；`GET /task/<taskId>` 返回进度字典 `{status, done, total, results, folder}`，未知 taskId 返回 404。所有响应带 `Access-Control-Allow-Origin: *`，POST 的 OPTIONS 预检返回 204。服务只绑定 127.0.0.1:23987。

- [ ] **Step 1: 写失败的测试**

`helper/tests/test_server.py`：

```python
import time

import server


def test_health():
    client = server.app.test_client()
    r = client.get('/health')
    assert r.status_code == 200
    body = r.get_json()
    assert body['status'] == 'ok'
    assert r.headers['Access-Control-Allow-Origin'] == '*'


def test_task_flow(monkeypatch):
    def instant(note, state, base_dir=None):
        state['done'] = state['total']
        state['results'] = [{'index': 1, 'type': 'image', 'ok': True, 'files': ['01.png'], 'error': ''}]
        state['folder'] = '/tmp/x'
        state['status'] = 'done'

    monkeypatch.setattr(server, 'process_task', instant)
    client = server.app.test_client()
    r = client.post(
        '/task',
        json={'noteId': 'abc', 'title': 't', 'items': [{'index': 1, 'type': 'image', 'imageUrl': 'http://x', 'videoUrl': None}]},
    )
    assert r.status_code == 200
    task_id = r.get_json()['taskId']
    time.sleep(0.3)
    st = client.get(f'/task/{task_id}').get_json()
    assert st['status'] == 'done'
    assert st['total'] == 1
    assert st['results'][0]['ok'] is True


def test_task_not_found():
    client = server.app.test_client()
    assert client.get('/task/nope').status_code == 404


def test_options_preflight():
    client = server.app.test_client()
    assert client.options('/task').status_code == 204
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd helper && .venv/bin/python -m pytest tests/test_server.py -v`
Expected: FAIL，ModuleNotFoundError: No module named 'server'

- [ ] **Step 3: 写实现**

`helper/server.py`：

```python
import threading
import uuid

from flask import Flask, jsonify, request

from pipeline import process_task

VERSION = '0.1.0'
app = Flask(__name__)
TASKS = {}


@app.after_request
def cors(resp):
    resp.headers['Access-Control-Allow-Origin'] = '*'
    resp.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return resp


@app.route('/health')
def health():
    return jsonify({'status': 'ok', 'version': VERSION})


@app.route('/task', methods=['POST', 'OPTIONS'])
def create_task():
    if request.method == 'OPTIONS':
        return ('', 204)
    note = request.get_json(force=True)
    task_id = uuid.uuid4().hex
    state = {
        'status': 'running',
        'done': 0,
        'total': len(note.get('items', [])),
        'results': [],
        'folder': '',
    }
    TASKS[task_id] = state
    threading.Thread(target=process_task, args=(note, state), daemon=True).start()
    return jsonify({'taskId': task_id})


@app.route('/task/<task_id>')
def get_task(task_id):
    state = TASKS.get(task_id)
    if state is None:
        return jsonify({'error': 'not found'}), 404
    return jsonify(state)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=23987, threaded=True)
```

- [ ] **Step 4: 跑测试确认通过**

Run: `cd helper && .venv/bin/python -m pytest tests/ -v`
Expected: 全部测试 PASS

- [ ] **Step 5: 手动冒烟**

```bash
cd helper && .venv/bin/python server.py &
sleep 1
curl -s http://127.0.0.1:23987/health
```

Expected: 输出 `{"status":"ok","version":"0.1.0"}`。验证后 `kill %1` 停掉。

- [ ] **Step 6: 提交**

```bash
git add helper/server.py helper/tests/test_server.py
git commit -m "功能: 本地任务服务，健康检查与任务进度接口"
```

---

### Task 11: 插件接入小助手

**Files:**
- Modify: `extension/content.js`（替换 onClick，追加小助手通信函数）

**Interfaces:**
- Consumes: Task 10 的三个 HTTP 接口；Task 4 的 `XHS_BASIC_DOWNLOAD` 消息协议
- Produces: 完整的点击行为，小助手在线走完整流程，离线或异常降级基础模式

- [ ] **Step 1: 追加小助手通信函数**

在 `extension/content.js` 的 `parseCurrentNote` 之后加入：

```js
const HELPER = "http://127.0.0.1:23987";

async function helperOnline() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(function () { ctrl.abort(); }, 1500);
    const res = await fetch(HELPER + "/health", { signal: ctrl.signal });
    clearTimeout(t);
    return res.ok;
  } catch (e) {
    return false;
  }
}

async function submitToHelper(note) {
  const res = await fetch(HELPER + "/task", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(note),
  });
  if (!res.ok) throw new Error("helper " + res.status);
  return (await res.json()).taskId;
}

function pollHelper(taskId) {
  const timer = setInterval(async function () {
    try {
      const res = await fetch(HELPER + "/task/" + taskId);
      const st = await res.json();
      if (st.status === "done") {
        clearInterval(timer);
        const failed = st.results.filter(function (r) { return !r.ok; });
        if (failed.length === 0) {
          setStatus("完成，已保存到图片文件夹", 8000);
        } else {
          setStatus("完成，" + failed.length + " 项失败", 8000);
          console.log("[小红书壁纸下载器] 失败明细", failed);
        }
      } else {
        setStatus("处理中 " + st.done + "/" + st.total);
      }
    } catch (e) {
      clearInterval(timer);
      setStatus("与小助手通信中断", 6000);
    }
  }, 1500);
}
```

- [ ] **Step 2: 替换 onClick**

把 Task 4 版本的 `onClick` 整个替换为：

```js
async function onClick() {
  setStatus("解析中");
  const note = await parseCurrentNote();
  if (!note) {
    setStatus("解析失败，请刷新页面重试", 4000);
    return;
  }
  if (await helperOnline()) {
    try {
      setStatus("已提交小助手");
      pollHelper(await submitToHelper(note));
    } catch (e) {
      chrome.runtime.sendMessage({ kind: "XHS_BASIC_DOWNLOAD", note: note });
      setStatus("小助手异常，已改用基础下载", 6000);
    }
  } else {
    chrome.runtime.sendMessage({ kind: "XHS_BASIC_DOWNLOAD", note: note });
    setStatus("未检测到小助手，基础模式下载中", 6000);
  }
}
```

- [ ] **Step 3: 手动验证在线流程**

```bash
cd helper && .venv/bin/python server.py &
```

1. `chrome://extensions` 刷新插件
2. 打开一篇多图笔记点下载

Expected: 按钮依次显示已提交小助手、处理中 N/M、完成已保存到图片文件夹；`~/Pictures/小红书壁纸/笔记标题/` 出现 01.png 等文件。此时修复引擎还没装，低清图的结果 error 里会有 AI 修复未执行，属预期。

- [ ] **Step 4: 手动验证降级流程**

```bash
kill %1
```

再点一次下载按钮。

Expected: 按钮显示未检测到小助手基础模式下载中，文件出现在 `~/Downloads/小红书壁纸/` 下。

- [ ] **Step 5: 提交**

```bash
git add extension/content.js
git commit -m "功能: 插件接入小助手，在线完整流程与离线降级"
```

---

### Task 12: 一键安装脚本 install.sh

**Files:**
- Create: `install.sh`

**Interfaces:**
- Consumes: `helper/requirements.txt`、`helper/server.py`、`helper/bin` 目录约定（enhance.py 的 BIN_DIR）
- Produces: 装好虚拟环境、下载修复引擎到 `helper/bin/`、注册 launchd 开机自启并立即启动服务

- [ ] **Step 1: 写脚本**

`install.sh`（仓库根目录）：

```bash
#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/helper"

echo "第一步 创建 Python 运行环境"
python3 -m venv .venv
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q

echo "第二步 下载 AI 修复引擎"
if [ ! -f bin/realesrgan-ncnn-vulkan ]; then
  mkdir -p bin
  curl -L -o /tmp/realesrgan.zip \
    "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip"
  unzip -o -q /tmp/realesrgan.zip -d bin
  chmod +x bin/realesrgan-ncnn-vulkan
  xattr -dr com.apple.quarantine bin 2>/dev/null || true
fi

echo "第三步 配置开机自启"
PLIST="$HOME/Library/LaunchAgents/com.xhs.wallpaper.helper.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.xhs.wallpaper.helper</string>
  <key>ProgramArguments</key><array>
    <string>$(pwd)/.venv/bin/python</string>
    <string>$(pwd)/server.py</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>/tmp/xhs-wallpaper-helper.log</string>
</dict></plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"

sleep 2
if curl -s http://127.0.0.1:23987/health | grep -q '"ok"'; then
  echo "安装完成，小助手已在后台运行"
else
  echo "安装完成，但小助手未能启动，日志见 /tmp/xhs-wallpaper-helper.log"
  exit 1
fi
```

- [ ] **Step 2: 运行验证**

```bash
chmod +x install.sh
./install.sh
launchctl list | grep com.xhs.wallpaper.helper
curl -s http://127.0.0.1:23987/health
```

Expected: 脚本输出安装完成小助手已在后台运行；launchctl 列表有该条目；health 返回 ok。修复引擎的 20220424 macOS 构建为 x86 架构，Apple Silicon 上经 Rosetta 运行，首次执行慢属正常；若提示需要安装 Rosetta，运行 `softwareupdate --install-rosetta --agree-to-license`。

- [ ] **Step 3: 验证修复引擎真实可用**

```bash
cd helper
.venv/bin/python - <<'EOF'
from pathlib import Path
from PIL import Image
import enhance
src = Path('/tmp/xhs_test.png')
Image.new('RGB', (400, 300), 'orange').save(src)
out = enhance.enhance_image(src, 4)
with Image.open(out) as im:
    print(im.width, im.height)
EOF
```

Expected: 输出 `1600 1200`，说明真实引擎完成 4 倍放大。

- [ ] **Step 4: 提交**

```bash
git add install.sh
git commit -m "构建: 一键安装脚本，环境引擎与开机自启"
```

---

### Task 13: 验收、真实数据回归测试与 README

**Files:**
- Create: `extension/fixtures/note-snapshot.json`
- Create: `extension/parser.realdata.test.js`
- Create: `README.md`

**Interfaces:**
- Consumes: 全部已完成组件
- Produces: 可开源发布的仓库

- [ ] **Step 1: 采集真实页面快照做回归测试**

在 Chrome 打开一篇含动态图片的笔记，开发者工具 Console 执行：

```js
copy(JSON.stringify(window.__INITIAL_STATE__.note.noteDetailMap))
```

粘贴保存为 `extension/fixtures/note-snapshot.json`。脱敏检查：删掉 JSON 里的 user 相关字段（搜索 `"user"`、`"nickname"`、`"avatar"` 并把对应对象值替换为 `{}`），确认无个人登录信息后再提交。

- [ ] **Step 2: 写回归测试**

`extension/parser.realdata.test.js`：

```js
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
```

Run: `node --test extension/`
Expected: 全部 PASS。若失败说明真实结构与 parser 假设不符，先修 parser.js 再回来。

- [ ] **Step 3: 执行手动验收清单**

逐项执行并记录结果，全部通过才算完成：

1. 单图笔记：下载后文件夹里恰有一张图
2. 多图笔记：图片数量与笔记一致，编号连续
3. 含动态图片笔记：有 NN_动图.mp4、NN_LivePhoto.jpg、NN_LivePhoto.mov
4. 低清图笔记：出现 NN_修复.png 与 NN_原始.png，肉眼对比修复效果
5. 标题含表情符号的笔记：文件夹名正常
6. 超长标题笔记：文件夹名截断在 50 字内
7. 基础模式：停掉小助手后下载，文件落在浏览器下载目录
8. 小助手中途退出：下载中 kill 掉服务，按钮显示通信中断而非卡死
9. Live Photo 验收：访达中同时选中 NN_LivePhoto.jpg 和 NN_LivePhoto.mov 隔空投送到 iPhone，相册合并为一张实况照片，能在系统设置里设为锁屏壁纸且按住会动。若相册没有合并，改为在 `livephoto.py` 中把视频直接以 .mp4 后缀传给 makelive 再试
10. Mac 动态壁纸：NN_动图.mp4 能被动态壁纸软件正常加载播放

- [ ] **Step 4: 写 README**

`README.md`：

```markdown
# 小红书壁纸下载器

一键下载小红书笔记里的原图和动态图片。清晰度不足的图自动经过 AI 修复，动态图片同时产出电脑动态壁纸用的视频版和 iPhone 锁屏用的 Live Photo 版。

## 功能

- 笔记页一键下载全部图片，画质为作者上传的原图
- 短边低于 1440 像素的图自动用 Real-ESRGAN 修复放大，原始版本同时保留
- 动态图片保存为 MP4 视频，可直接用于 Mac 动态壁纸软件
- 动态图片转换出 Live Photo 配对文件，隔空投送到 iPhone 后可设为锁屏实况壁纸
- 未安装小助手时插件也能独立使用，原图和视频直接存到浏览器下载目录

## 安装

第一步，安装浏览器插件。下载本仓库，打开 Chrome 的扩展程序页面，开启右上角的开发者模式，点击加载已解压的扩展程序，选择仓库里的 extension 文件夹。

第二步，安装本地小助手，目前仅支持 Mac。打开终端，进入仓库目录，执行：

    ./install.sh

脚本会自动创建运行环境、下载 AI 修复引擎、设置开机自启，整个过程只需等待几分钟。

## 使用

打开任意一篇小红书笔记，页面右下角会出现下载壁纸按钮，点击即可。文件保存在图片文件夹下的小红书壁纸目录，每篇笔记一个子文件夹。

把 Live Photo 传到 iPhone：在访达里同时选中同名的 jpg 和 mov 两个文件，隔空投送到手机，相册会自动合并为一张实况照片，然后在设置的壁纸里选它作为锁屏，按住屏幕就会动。

## 常见问题

- 点击后提示解析失败：多半是小红书页面改版，欢迎到 issue 区反馈
- 基础模式下图片是 webp 格式：安装小助手后会自动转成 PNG
- 修复很慢：AI 修复在本机运行，一张图几秒到十几秒属正常
- Windows 用户：目前可使用插件的基础下载，小助手安装脚本暂只支持 Mac

## 免责声明

本工具仅供个人收藏欣赏使用。下载内容的版权归原作者所有，请勿用于商业用途或二次传播。

## 许可证

MIT
```

- [ ] **Step 5: 全量测试后提交**

```bash
node --test extension/
cd helper && .venv/bin/python -m pytest tests/ -v && cd ..
git add extension/fixtures/ extension/parser.realdata.test.js README.md
git commit -m "文档: README 与真实数据回归测试，完成验收"
```

Expected: JS 与 Python 测试全部 PASS。
