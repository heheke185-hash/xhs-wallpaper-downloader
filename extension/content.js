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
  chrome.runtime.sendMessage({ kind: "XHS_BASIC_DOWNLOAD", note: note });
  setStatus("已交给浏览器下载", 4000);
}

chrome.runtime.onMessage.addListener(function (msg) {
  if (msg.kind === "XHS_RESULT") setStatus(msg.text, 6000);
});

setInterval(function () {
  if (currentNoteId()) {
    ensureButton();
  } else {
    removeButton();
  }
}, 600);
