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
