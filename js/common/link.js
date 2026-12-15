import "./chrome-shim.js";

const FEEDBACK_FORM_URL = "https://forms.gle/P28xcmNM42gV9fsb9";

new class {
  constructor() {
    const manifest = chrome.runtime.getManifest();
    document.querySelectorAll(".lnk-rate").forEach((el) => {
      el.setAttribute("href", FEEDBACK_FORM_URL);
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    });

    const shareLinks = document.querySelectorAll(".lnk-share");
    if (shareLinks.length && manifest.homepage_url) {
      shareLinks.forEach((el) => el.setAttribute("href", manifest.homepage_url));
    }
  }
};