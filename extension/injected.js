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

  function diag() {
    var out = { hasState: false };
    try {
      var s = window.__INITIAL_STATE__;
      out.hasState = !!s;
      if (s) {
        out.topKeys = Object.keys(s);
        out.noteKeys = s.note ? Object.keys(s.note) : null;
        var m = s.note && s.note.noteDetailMap;
        out.mapKeys = m ? Object.keys(m) : null;
        if (m) {
          out.entries = Object.keys(m).slice(0, 5).map(function (k) {
            var e0 = m[k] || {};
            var n = e0.note || {};
            return {
              id: k,
              entryKeys: Object.keys(e0),
              noteKeys: Object.keys(n),
              imageCount: n.imageList ? n.imageList.length : null,
              firstImageKeys: n.imageList && n.imageList[0] ? Object.keys(n.imageList[0]) : null
            };
          });
        }
        try {
          out.stringifyLen = JSON.stringify(s, function (k, v) { return v === undefined ? null : v; }).length;
        } catch (e) {
          out.stringifyErr = String(e);
        }
      }
    } catch (e) {
      out.diagErr = String(e);
    }
    window.dispatchEvent(new CustomEvent("xhs-diag", { detail: JSON.stringify(out) }));
  }

  window.addEventListener("xhs-state-request", send);
  window.addEventListener("xhs-diag-request", diag);
})();
