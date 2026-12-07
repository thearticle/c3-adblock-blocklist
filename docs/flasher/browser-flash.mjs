const firmwareImages = {
  c531b3b22fa2be5ac26482e5d56ac1ddc45acb9625aa57f57bea5344b463b976: {label: "r4 factory", factory: true, appLength: 1368352},
  "1394d73381b9573158a69abe55736985a5651f9bc3724f3885753d42b112713e": {label: "192.168.1.250 factory", factory: true, appLength: 1368448},
  "08c6c5873b32e08a3aa582cc92389044c421044fe300734f124835fb0950f947": {label: "192.168.1.250 OTA", factory: false}
};
const partitionHash = "2931d641b35b3016cac8785d21c0077dd0b2cc86f0ec9def07ed9dd16ef2ef5c";

async function sha256(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}
const $ = id => document.getElementById(id);
const pick = $("factory-image");
let installPlan;
const terminal = $("usb-terminal");
const receipt = $("flash-receipt");
const flash = $("usb-flash");
const factoryDialog = $("factory-dialog");
const terminalScroll = $("usb-terminal-scroll");
const board = document.querySelector(".device");

const buttons = [$("usb-identify"), $("usb-disconnect")];
const android = /Android/.test(navigator.userAgent);
const useWebUsb = android || !navigator.serial;
const supported = isSecureContext && Boolean(useWebUsb ? navigator.usb : navigator.serial);
let requestPort, ESPLoader, Transport, MD5, transport, loader, image, busy = false;
let log = "";

function stage(key, title, message, percent = null) {
  board.dataset.stage = terminal.dataset.stage = key;
  $("usb-idle").textContent = key === "ready" ? message || title : title;
  $("usb-stage").textContent = title;
  const follow = terminalFollowsOutput();
  $("usb-status").textContent = message;
  if (follow) terminalScroll.scrollTop = terminalScroll.scrollHeight;
  drawProgress(percent);
}

function drawProgress(percent) {
  const bar = $("usb-progress");
  if (percent === null) bar.removeAttribute("value");
  else bar.value = percent;
  board.toggleAttribute("data-spinning", percent === null);
  board.style.setProperty("--remaining", 100 - (percent ?? 0));
}

function canFlash() {
  return !busy && loader && installPlan && image && (installPlan.kind === "reflash" || image.factory);
}

function controls() {
  buttons[0].disabled = busy || (receipt.hidden && (!requestPort || Boolean(loader)));
  buttons[0].setAttribute("aria-label", receipt.hidden ? "Identify ESP32-C3" : "Return to the flasher");
  buttons[1].hidden = !installPlan || !loader;
  buttons[1].disabled = busy || buttons[1].hidden;
  flash.hidden = !installPlan;
  flash.disabled = !canFlash();
  flash.textContent = installPlan?.kind === "recovery" ? "Factory recovery available" : "Flash Firmware";
  board.toggleAttribute("data-interactive", receipt.hidden && !buttons[0].disabled);
  pick.hidden = $("firmware-picker").hidden = !installPlan;
  pick.disabled = busy || !installPlan;
  $("manual-boot-option").hidden = busy || Boolean(loader);
  $("usb-manual-boot").disabled = busy || Boolean(loader);
}

function terminalFollowsOutput() {
  return terminalScroll.scrollHeight - terminalScroll.scrollTop - terminalScroll.clientHeight < 24;
}

function append(text) {
  const follow = terminalFollowsOutput();
  log = (log + text).slice(-14000);
  $("usb-log").textContent = log;
  if (follow) terminalScroll.scrollTop = terminalScroll.scrollHeight;
}

async function close(reset) {
  const current = loader;
  loader = undefined;
  installPlan = undefined;
  if (!transport) return;
  try {
    if (reset && current) {
      await transport.setRTS(true);
      await new Promise(resolve => setTimeout(resolve, 100));
      await current.after();
      return true;
    }
  } catch (error) {
    append("\nReset unavailable: " + error.message);
  } finally {
    try { await transport.disconnect(); }
    catch (error) { append("\nUSB close: " + error.message); }
    transport = undefined;
  }
}

function isUsbClaimError(error) {
  return /claimInterface|unable to claim interface/i.test(error.message);
}

async function identifyPort(port, resetMode) {
  for (let attempt = 0; ; attempt++) {
    transport = new Transport(port);
    loader = new ESPLoader({transport, baudrate: 115200, terminal: {
      clean: () => {}, write: append, writeLine: line => append(line + "\n")
    }});
    try {
      await loader.main(resetMode);
      return;
    } catch (error) {
      if (!useWebUsb || attempt > 0 || !isUsbClaimError(error)) throw error;
      await close(false);
      stage("connect", "Retrying USB connection", "Reopening the selected USB device.");
      append("\nUSB interface claim failed. Reopening once.\n");
    }
  }
}

async function run(operation) {
  if (busy) return;
  busy = true;
  terminal.hidden = false;
  controls();
  try { return await operation(); }
  catch (error) {
    await close(false);
    $("usb-board").hidden = true;
    const cancelled = error.name === "NotFoundError";
    if (useWebUsb && isUsbClaimError(error)) {
      append("\n" + error.message + "\n");
      stage("error", "USB interface unavailable",
        "Android or another app may be holding the USB interface. Close other USB apps, unplug and reconnect the board, and retry in updated Google Chrome. If the same error returns, use the Windows companion.", 0);
    } else {
      stage(cancelled ? "ready" : "error", cancelled ? "USB selection cancelled" : "Operation stopped",
        cancelled ? "Tap the board three times when ready." : error.message + " Check the USB connection before retrying.", 0);
    }
  } finally {
    busy = false;
    controls();
    if (!receipt.hidden) buttons[0].focus({preventScroll: true});
  }
}

function showFileStatus() {
  $("factory-status").textContent = "Verified ? " + image.label +
    (installPlan && installPlan.kind !== "reflash" && !image.factory ? " ? This board needs a 4 MB factory image." : "");
}

pick.onchange = async () => {
  image = undefined;
  controls();
  const file = pick.files[0];
  $("firmware-filename").textContent = file?.name ?? "";
  const status = $("factory-status");
  if (!file) { status.textContent = ""; return; }
  await run(async () => {
    stage("validate", "Validating firmware", "Checking the SHA-256 of the selected file.");
    try {
      if (![0x400000, 1368448].includes(file.size)) throw new Error("Choose a supported factory or OTA firmware .bin.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = await sha256(bytes);
      if (pick.files[0] !== file) return;
      if (!Object.hasOwn(firmwareImages, hash)) throw new Error("The file does not match a verified firmware image.");
      image = {...firmwareImages[hash], bytes};
      showFileStatus();
      if (installPlan && installPlan.kind !== "reflash" && !image.factory) {
        stage("identified", "OTA image verified", "Choose a verified 4 MB factory image for this board.", 0);
      } else {
        stage("identified", loader ? "Board and file ready" : "Board required",
          loader ? "You can now tap Flash Firmware." : "Firmware file verified. Tap the board three times to connect the ESP32-C3.", 0);
      }
    } catch (error) {
      if (pick.files[0] === file) status.textContent = error.message;
      stage("error", "Firmware file rejected", error.message, 0);
    }
  });
};

let boardTaps = 0;
let lastBoardTap;
buttons[0].addEventListener("pointerup", event => {
  if (!receipt.hidden || !event.isPrimary || event.button !== 0 || buttons[0].disabled) return;
  const consecutive = lastBoardTap && event.timeStamp - lastBoardTap.time < 500 &&
    Math.hypot(event.clientX - lastBoardTap.x, event.clientY - lastBoardTap.y) < 42;
  boardTaps = consecutive ? boardTaps + 1 : 1;
  lastBoardTap = {time: event.timeStamp, x: event.clientX, y: event.clientY};
  navigator.vibrate?.(boardTaps === 3 ? 28 : 12);
  if (boardTaps !== 3) return;
  boardTaps = 0;
  lastBoardTap = undefined;
  identifyBoard();
});
buttons[0].onclick = event => {
  if (receipt.hidden && event.detail === 0) identifyBoard();
};

function identifyBoard() {
  const previousTop = board.getBoundingClientRect().top;
  const operation = run(async () => {
    $("usb-board").hidden = true;
    log = "";
    append("");
    stage("connect", "Choose USB device", "Allow Chrome to access your ESP32-C3.");
    const port = await requestPort();
    const {usbVendorId, usbProductId} = port.getInfo();
    if (usbVendorId !== undefined && usbProductId !== undefined) {
      const id = number => number.toString(16).padStart(4, "0");
      append("USB device " + id(usbVendorId) + ":" + id(usbProductId) + "\n");
    }
    stage("identify", "Identifying board", "Reading chip, flash size and MAC.");
    const resetMode = $("usb-manual-boot").checked ? "no_reset" :
      usbVendorId === 0x303a && usbProductId === 0x1001 ? "usb_reset" : "default_reset";
    await identifyPort(port, resetMode);
    if (loader.chip.CHIP_NAME !== "ESP32-C3") throw new Error("This installer requires an ESP32-C3.");
    if (await loader.detectFlashSize() !== "4MB") throw new Error("This installer requires a detected 4 MB flash chip.");
    $("usb-chip").textContent = loader.chip.CHIP_NAME;
    $("usb-size").textContent = "4 MB";
    $("usb-mac").textContent = (await loader.chip.readMac(loader)).toUpperCase();
    $("usb-board").hidden = false;
    installPlan = await detectInstallPlan();
    if (image) showFileStatus();
    if (installPlan.kind === "recovery") {
      stage("identified", "Board identified", installPlan.reason +
        " Factory recovery requires a verified 4 MB image and clears saved data.", 0);
      return;
    }
    stage("identified", installPlan.kind === "factory" ? "First install detected" : "Firmware reflash detected",
      installPlan.kind === "factory" && !image?.factory ? "Choose a verified 4 MB factory image." :
        image ? "You can now tap Flash Firmware." : "Choose a verified firmware image.", 0);
  });
  glideBoardFrom(previousTop);
  return operation;
}

let boardGlide;
function glideBoardFrom(previousTop) {
  boardGlide?.cancel();
  const shift = previousTop - board.getBoundingClientRect().top;
  if (shift && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    boardGlide = board.animate(
      [{transform: "translateY(" + shift + "px)"}, {transform: "translateY(0)"}],
      {duration: 460, easing: "cubic-bezier(.22,.61,.36,1)"}
    );
  }
}

function resetView() {
  const previousTop = board.getBoundingClientRect().top;
  receipt.hidden = true;
  image = undefined;
  pick.value = "";
  $("firmware-filename").textContent = "";
  $("factory-status").textContent = "";
  $("usb-board").hidden = true;
  log = "";
  append("");
  terminal.hidden = true;
  stage("ready", "Ready to connect", "", 0);
  controls();
  glideBoardFrom(previousTop);
}

buttons[1].onclick = async () => {
  const restoreFocus = document.activeElement === buttons[1];
  await run(async () => {
    await close(true);
    resetView();
  });
  if (restoreFocus) buttons[0].focus({preventScroll: true});
};

document.addEventListener("click", () => {
  if (receipt.hidden || busy) return;
  resetView();
  buttons[0].focus({preventScroll: true});
});

function showFlashReceipt(restarted) {
  $("receipt-mac").textContent = $("usb-mac").textContent;
  $("receipt-firmware").textContent = image.label;
  $("firmware-filename").textContent = "";
  $("factory-status").textContent = "";
  $("receipt-note").textContent = restarted ? "" : "Restart the board manually.";
  terminal.hidden = true;
  receipt.hidden = false;
  stage("done", "Firmware flashed and verified", "", 100);
}

function otaCrc(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function write(data, address, title, completed = 0, planned = data.length) {
  const percentage = fraction => Math.floor((completed + fraction * data.length) * 100 / planned);
  stage("write", title, "Keep the USB cable connected.", percentage(0));
  await loader.writeFlash({
    fileArray: [{data, address}], flashSize: "keep", flashMode: "keep", flashFreq: "keep",
    eraseAll: false, compress: true, calculateMD5Hash: value => MD5(value),
    reportProgress: (_, written, total) => {
      if (written >= total) stage("verify", "Verifying flash", "Checking the written bytes against the image.");
      else {
        const percent = percentage(total > 0 ? written / total : 0);
        drawProgress(percent);
      }
    }
  });
}

async function detectInstallPlan() {
  stage("prepare", "Checking installed firmware", "Determining whether this board needs a first install or a reflash.");
  const table = await loader.readFlash(0x8000, 4096);
  if (table.length !== 4096) throw new Error("Could not read the partition table.");
  if (table.every(byte => byte === 255)) {
    for (const [address, length] of [[0, 0x10000], [0x10000, 4096], [0x160000, 4096], [0x2b0000, 8192]]) {
      const data = await loader.readFlash(address, length);
      if (data.length !== length) throw new Error("Incomplete flash read. Reconnect the board and retry.");
      if (!data.every(byte => byte === 255)) {
        return {kind: "recovery", reason: "The board contains existing flash data."};
      }
    }
    return {kind: "factory"};
  }
  if (await sha256(table) !== partitionHash) {
    return {kind: "recovery", reason: "The partition layout is unfamiliar."};
  }
  const ota = await loader.readFlash(0xe000, 8192);
  if (ota.length !== 8192) throw new Error("Incomplete boot metadata read.");
  const view = new DataView(ota.buffer, ota.byteOffset, ota.byteLength);
  const entries = [0, 4096].map(offset => ({
    offset, seq: view.getUint32(offset, true), state: view.getUint32(offset + 24, true),
    valid: view.getUint32(offset + 28, true) === otaCrc(ota.subarray(offset, offset + 4))
  })).filter(entry => entry.valid && entry.seq > 0 && entry.seq < 0xffffffff && ![3, 4].includes(entry.state))
    .sort((a, b) => b.seq - a.seq);
  const active = entries[0];
  if (!active || entries[1]?.seq === active.seq || active.seq >= 0xfffffffe) {
    return {kind: "recovery", reason: "The active firmware slot could not be determined."};
  }
  const slots = [0x10000, 0x160000];
  const activeApp = await loader.readFlash(slots[(active.seq - 1) % 2], 0x150000);
  if (activeApp.length !== 0x150000) throw new Error("Incomplete firmware slot read.");
  if (activeApp[0] !== 0xe9 || !new TextDecoder().decode(activeApp).includes("[c3-adblock] booting")) {
    return {kind: "recovery", reason: "The active slot could not be identified as C3 AdBlock."};
  }
  return {kind: "reflash", active, slots};
}

async function reflash() {
  const {active, slots} = installPlan;
  const app = image.factory ? image.bytes.subarray(0x10000, 0x10000 + image.appLength) : image.bytes;
  const planned = app.length + 4096;
  await write(app, slots[active.seq % 2], "Writing inactive firmware slot", 0, planned);
  const entry = new Uint8Array(32).fill(255);
  const next = new DataView(entry.buffer);
  next.setUint32(0, active.seq + 1, true);
  next.setUint32(28, otaCrc(entry.subarray(0, 4)), true);
  // esptool verifies hashes across flash-aligned data. Pad the boot record to a full sector.
  const sector = new Uint8Array(4096).fill(255);
  sector.set(entry);
  await write(sector, 0xe000 + (4096 - active.offset), "Switching boot slot", app.length, planned);
}

const reflashFirmware = () => run(async () => {
  await reflash();
  stage("restart", "Restarting", "Releasing the USB connection.");
  const restarted = await close(true);
  showFlashReceipt(restarted);
});

flash.onclick = () => {
  if (!canFlash()) return;
  if (installPlan.kind === "reflash") { reflashFirmware(); return; }
  $("factory-title").textContent = installPlan.kind === "recovery" ? "Confirm factory recovery" : "Factory install";
  factoryDialog.returnValue = "";
  factoryDialog.showModal();
};
factoryDialog.addEventListener("close", () => {
  if (factoryDialog.returnValue !== "install" || !canFlash() || installPlan.kind === "reflash") return;
  run(async () => {
    await write(image.bytes, 0, "Writing factory image");
    stage("restart", "Restarting", "Releasing the USB connection.");
    const restarted = await close(true);
    showFlashReceipt(restarted);
  });
});

const jtagFilter = {vendorId: 0x303a, productId: 0x1001};
async function usbPortSelector(adapter) {
  const {UsbSerialPort} = await import("https://unpkg.com/esp-web-tools@10.5.2/dist/web/port-3AmrEwYL.js");
  let authorized = [];
  const refresh = async () => {
    authorized = await navigator.usb.getDevices().catch(() => []);
  };
  await refresh();
  navigator.usb.addEventListener("connect", refresh);
  navigator.usb.addEventListener("disconnect", event => {
    authorized = authorized.filter(device => device !== event.device);
    refresh();
  });
  return async () => {
    const matching = authorized.filter(device => device.vendorId === jtagFilter.vendorId && device.productId === jtagFilter.productId);
    const device = matching.length === 1 ? matching[0] : await navigator.usb.requestDevice({
      filters: matching.length > 1 ? [jtagFilter] : [jtagFilter, ...adapter.usbSerialFilters()]
    });
    if (!authorized.includes(device)) authorized.push(device);
    const driver = adapter.findUsbSerialDriver(device);
    if (!driver) throw new Error("Unsupported USB serial device.");
    return new UsbSerialPort(device, await driver.load());
  };
}

async function initialize() {
  if (!supported) {
    terminal.hidden = false;
    stage("error", "USB access unavailable", "Open this HTTPS page in Android Chrome or desktop Chrome or Edge.", 0);
    return;
  }
  try {
    const [esp, cryptoJs, usb] = await Promise.all([
      import("https://esm.sh/esptool-js@0.7.0?bundle"),
      import("https://esm.sh/crypto-js@4.2.0?bundle"),
      useWebUsb ? import("https://unpkg.com/esp-web-tools@10.5.2/dist/web/index-rScOpSrP.js") : null
    ]);
    ({ESPLoader, Transport} = esp);
    MD5 = data => cryptoJs.default.MD5(cryptoJs.default.lib.WordArray.create(data)).toString();
    if (useWebUsb) {
      requestPort = await usbPortSelector(usb.i);
    } else {
      const ports = await navigator.serial.getPorts().catch(() => []);
      requestPort = () => {
        const matching = ports.filter(port => {
          const info = port.getInfo();
          return info.usbVendorId === jtagFilter.vendorId && info.usbProductId === jtagFilter.productId;
        });
        return matching.length === 1 ? matching[0] : navigator.serial.requestPort();
      };
      navigator.serial.addEventListener("connect", async () => {
        const connected = await navigator.serial.getPorts().catch(() => ports);
        if (connected !== ports) ports.splice(0, ports.length, ...connected);
      });
      navigator.serial.addEventListener("disconnect", event => {
        const index = ports.indexOf(event.target);
        if (index !== -1) ports.splice(index, 1);
      });
    }
    stage("ready", "Ready to connect", useWebUsb ? "Connect with a USB OTG data cable." : "Connect the board with a USB data cable.", 0);
  } catch (error) {
    terminal.hidden = false;
    stage("error", "USB tools could not load", error.message, 0);
  }
  controls();
}

initialize();
