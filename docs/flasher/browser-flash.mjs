const expectedHash = "c531b3b22fa2be5ac26482e5d56ac1ddc45acb9625aa57f57bea5344b463b976";
const image = document.getElementById("factory-image");
const confirm = document.getElementById("factory-confirm");
const install = document.getElementById("browser-install");
const status = document.getElementById("factory-status");
let manifestUrl;
let imageUrl;

confirm.addEventListener("change", () => {
  install.hidden = !confirm.checked || !manifestUrl;
});

image.addEventListener("change", async () => {
  confirm.checked = false;
  confirm.disabled = true;
  install.hidden = true;
  install.removeAttribute("manifest");
  if (manifestUrl) URL.revokeObjectURL(manifestUrl);
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  manifestUrl = imageUrl = undefined;
  const file = image.files[0];
  if (!file) {
    status.textContent = "Select the verified r4 factory image.";
    return;
  }
  status.textContent = "Verifying factory image…";
  try {
    if (file.size !== 4 * 1024 * 1024) throw new Error("Choose the full 4 MB factory image.");
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    if (image.files[0] !== file) return;
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (hash !== expectedHash) throw new Error("This file does not match the verified C3 AdBlock r4 factory image.");
    await import("https://unpkg.com/esp-web-tools@10.5.2/dist/web/install-button.js");
    if (image.files[0] !== file) return;
    imageUrl = URL.createObjectURL(file);
    const manifest = {
      name: "C3 AdBlock",
      version: "flash-2026-12-02-r4",
      new_install_improv_wait_time: 0,
      builds: [{chipFamily: "ESP32-C3", parts: [{path: imageUrl, offset: 0}]}]
    };
    manifestUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], {type: "application/json"}));
    install.setAttribute("manifest", manifestUrl);
    status.textContent = "Verified · r4 · 199,889 domains";
    confirm.disabled = false;
  } catch (error) {
    if (image.files[0] === file) status.textContent = error.message;
  }
});
