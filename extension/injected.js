(function (root) {
  function safeStringify(obj) {
    var seen = new WeakSet();
    return JSON.stringify(obj, function (k, v) {
      if (v === undefined) return null;
      if (typeof v === "function") return null;
      if (typeof v === "object" && v !== null) {
        if (seen.has(v)) return null;
        seen.add(v);
      }
      return v;
    });
  }

  function send() {
    var payload = null;
    try {
      var state = root.__INITIAL_STATE__;
      var map = state && state.note && state.note.noteDetailMap;
      if (map) {
        payload = safeStringify({ note: { noteDetailMap: map } });
      }
    } catch (e) {
      payload = null;
    }
    root.dispatchEvent(new CustomEvent("xhs-state", { detail: payload }));
  }

  function diag() {
    var out = { hasState: false };
    try {
      var s = root.__INITIAL_STATE__;
      out.hasState = !!s;
      if (s) {
        out.topKeys = Object.keys(s);
        out.noteKeys = s.note ? Object.keys(s.note) : null;
        var m = s.note && s.note.noteDetailMap;
        out.mapKeys = m ? Object.keys(m) : null;
        try {
          out.payloadLen = m ? safeStringify({ note: { noteDetailMap: m } }).length : null;
        } catch (e) {
          out.payloadErr = String(e);
        }
      }
    } catch (e) {
      out.diagErr = String(e);
    }
    root.dispatchEvent(new CustomEvent("xhs-diag", { detail: JSON.stringify(out) }));
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { safeStringify: safeStringify };
  }
  if (typeof root.addEventListener === "function") {
    root.addEventListener("xhs-state-request", send);
    root.addEventListener("xhs-diag-request", diag);
  }
})(typeof self !== "undefined" ? self : this);
