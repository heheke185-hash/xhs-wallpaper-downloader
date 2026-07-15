const NOTE_URL_RE = /\/(?:explore|discovery\/item)\/([0-9a-zA-Z]+)/;
const BTN_ID = "xhs-dl-btn";
let statusTimer = null;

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
  const state = await requestState();
  if (!state) return null;
  return XHSParser.extractNote(state, currentNoteId());
}

async function collectDiag() {
  const diagPayload = { time: new Date().toISOString(), url: location.href };
  diagPayload.injected = await new Promise(function (resolve) {
    const t = setTimeout(function () { resolve(null); }, 1500);
    function onDiag(e) {
      clearTimeout(t);
      window.removeEventListener("xhs-diag", onDiag);
      resolve(e.detail ? JSON.parse(e.detail) : null);
    }
    window.addEventListener("xhs-diag", onDiag);
    window.dispatchEvent(new CustomEvent("xhs-diag-request"));
  });
  try {
    await fetch(HELPER + "/debug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(diagPayload),
    });
  } catch (e) {}
}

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
      if (!res.ok) throw new Error("helper " + res.status);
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

async function onClick() {
  setStatus("解析中");
  const note = await parseCurrentNote();
  if (!note) {
    setStatus("解析失败，请刷新页面重试", 4000);
    collectDiag();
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
