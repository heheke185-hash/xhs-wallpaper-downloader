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
      .filter(function (img) { return img && typeof img === "object"; })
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

  function longTokens(url) {
    if (!url) return [];
    return url.split(/[/.!?]+/).filter(function (t) { return t.length > 15; });
  }

  function matchCurrentIndex(items, candidates) {
    var sorted = candidates.slice().sort(function (a, b) { return b.area - a.area; });
    for (var ci = 0; ci < sorted.length; ci++) {
      var src = sorted[ci].src;
      for (var ii = 0; ii < items.length; ii++) {
        var item = items[ii];
        var urls = [item.imageUrl, item.videoUrl].filter(Boolean);
        for (var ui = 0; ui < urls.length; ui++) {
          var tokens = longTokens(urls[ui]);
          for (var ti = 0; ti < tokens.length; ti++) {
            if (src.indexOf(tokens[ti]) !== -1) return item.index;
          }
        }
      }
    }
    return 0;
  }

  const api = {
    extractNote: extractNote,
    pickBestImageUrl: pickBestImageUrl,
    pickBestVideoUrl: pickBestVideoUrl,
    longTokens: longTokens,
    matchCurrentIndex: matchCurrentIndex,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.XHSParser = api;
  }
})(typeof self !== "undefined" ? self : this);
