let deferredPrompt = null;
function inApp() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}
function nascondiBanner() {
  const sec = document.querySelector(".installa-app");
  if (sec) sec.style.display = "none";
}
if (inApp()) { document.addEventListener("DOMContentLoaded", nascondiBanner); }
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener("appinstalled", nascondiBanner);
document.addEventListener("DOMContentLoaded", () => {
  if (inApp()) { nascondiBanner(); return; }
  const b = document.getElementById("btn-installa-app");
  if (!b) return;
  b.addEventListener("click", async () => {
    if (!deferredPrompt) {
      await new Promise((r) => setTimeout(r, 1200));
    }
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) {}
      deferredPrompt = null;
    } else {
      const h = document.getElementById("installa-app-hint");
      if (h) h.style.display = "block";
    }
  });
});
