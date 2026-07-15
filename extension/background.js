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
