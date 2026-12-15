"use strict";

async function loadJson(url) {
  try {
    const res = await fetch(url);
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Ignore fetch failure and try fallback
  }
  return null;
}

async function loadLocaleMessages() {
  const lang = (navigator.language || "en").trim();
  const candidates = Array.from(
    new Set([lang.replace("-", "_"), lang.split("-")[0], "en"])
  );

  for (const code of candidates) {
    const data = await loadJson(`/_locales/${code}/messages.json`);
    if (data) {
      return data;
    }
  }
  return {};
}

if (!globalThis.chrome?.i18n || !globalThis.chrome?.runtime?.getManifest) {
  const [manifest, messages] = await Promise.all([
    loadJson("/manifest.json"),
    loadLocaleMessages(),
  ]);

  const safeManifest = manifest || {
    homepage_url: "https://recorder.freeonlineapps.net/",
    version: "3.0.0",
  };

  globalThis.chrome = {
    ...(globalThis.chrome || {}),
    i18n: {
      getMessage(key) {
        return messages?.[key]?.message || "";
      },
    },
    runtime: {
      id: "screen-recorder-web",
      getManifest() {
        return safeManifest;
      },
    },
    tabs: {
      create({ url } = {}) {
        if (!url || url.startsWith("chrome://")) {
          console.warn("[Web Shim] Browser settings page cannot be opened directly:", url);
          return Promise.resolve();
        }
        return Promise.resolve();
      },
    },
  };
}
