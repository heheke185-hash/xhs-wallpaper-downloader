(function (root) {
  function safeStringify(obj) {
    function prune(value, ancestors) {
      if (value === undefined) return null;
      if (typeof value === "function") return null;
      if (value === null || typeof value !== "object") return value;
      if (ancestors.indexOf(value) !== -1) return null;
      var next = ancestors.concat([value]);
      if (Array.isArray(value)) {
        return value.map(function (v) { return prune(v, next); });
      }
      var out = {};
      for (var k in value) {
        if (Object.prototype.hasOwnProperty.call(value, k)) {
          out[k] = prune(value[k], next);
        }
      }
      return out;
    }
    return JSON.stringify(prune(obj, []));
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

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { safeStringify: safeStringify };
  }
  if (typeof root.addEventListener === "function") {
    root.addEventListener("xhs-state-request", send);
  }
})(typeof self !== "undefined" ? self : this);
