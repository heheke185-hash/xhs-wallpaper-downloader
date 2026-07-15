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
