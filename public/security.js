/* Cloudflare Turnstile integration for dynamically-created public forms. */
(() => {
  let configPromise = null;
  let scriptPromise = null;
  function getConfig() {
    if (!configPromise) {
      configPromise = fetch("/api/public/security-config", { cache: "no-store" })
        .then(response => response.ok ? response.json() : { enabled: false })
        .catch(() => ({ enabled: false }));
    }
    return configPromise;
  }
  function loadScript() {
    if (window.turnstile) return Promise.resolve();
    if (!scriptPromise) {
      scriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    }
    return scriptPromise;
  }
  async function mount(container, action) {
    const config = await getConfig();
    if (!config.enabled) return { required: false, token: () => "", reset: () => {} };
    let token = "";
    try {
      await loadScript();
      const widgetId = window.turnstile.render(container, {
        sitekey: config.siteKey,
        action,
        callback: value => { token = value; },
        "expired-callback": () => { token = ""; },
        "error-callback": () => { token = ""; },
      });
      return {
        required: true,
        token: () => token,
        reset: () => { token = ""; try { window.turnstile.reset(widgetId); } catch {} },
      };
    } catch {
      container.textContent = "Security verification could not load. Please refresh and try again.";
      return { required: true, token: () => "", reset: () => {} };
    }
  }
  window.HAUA_SECURITY = { mount };
})();
