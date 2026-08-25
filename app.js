(function () {
  "use strict";

  const core = window.BlockTypeCore;
  const $ = (id) => document.getElementById(id);
  const elements = {
    text: $("textInput"),
    charCount: $("charCount"),
    unsupported: $("unsupportedWarning"),
    glyphWidth: $("glyphWidthInput"),
    glyphHeight: $("glyphHeightInput"),
    fontStyle: $("fontStyleInput"),
    letterSpacing: $("letterSpacingInput"),
    lineSpacing: $("lineSpacingInput"),
    mirror: $("mirrorInput"),
    grid: $("gridInput"),
    canvas: $("previewCanvas"),
    shell: $("canvasShell"),
    empty: $("emptyState"),
    size: $("sizeInline"),
    blocks: $("blocksStat"),
    slabs: $("slabsStat"),
    stairs: $("stairsStat"),
    total: $("totalStat"),
    toast: $("toast"),
  };

  const defaults = Object.freeze({
    text: "ПРИВЕТ",
    glyphWidth: 7,
    glyphHeight: 10,
    fontStyle: "classic",
    letterSpacing: 1,
    lineSpacing: 2,
    detailMode: "all",
    mirror: false,
    grid: true,
  });

  let rendered = core.renderText(defaults.text, defaults);
  let cellSize = 20;
  let initialFitDone = false;
  let renderFrame;
  let toastTimer;

  function decodeSharedState() {
    const match = location.hash.match(/^#p=([^&]+)/);
    if (!match) return null;
    try {
      const normalized = match[1].replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }

  function readStoredState() {
    const shared = decodeSharedState();
    if (shared) return shared;
    try {
      return JSON.parse(localStorage.getItem("blocktype-project-v2")) || {};
    } catch {
      return {};
    }
  }

  function numberInRange(value, min, max, fallback) {
    const parsed = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(parsed) ? Math.round(parsed) : fallback));
  }

  function sanitizeState(candidate = {}) {
    return {
      text: String(candidate.text ?? defaults.text).slice(0, 160),
      glyphWidth: numberInRange(candidate.glyphWidth, 3, 24, defaults.glyphWidth),
      glyphHeight: numberInRange(candidate.glyphHeight, 5, 32, defaults.glyphHeight),
      letterSpacing: numberInRange(candidate.letterSpacing, 0, 12, defaults.letterSpacing),
      lineSpacing: numberInRange(candidate.lineSpacing, 0, 12, defaults.lineSpacing),
      fontStyle: ["classic", "bold", "outline", "italic"].includes(candidate.fontStyle) ? candidate.fontStyle : defaults.fontStyle,
      detailMode: ["blocks", "slabs", "stairs", "all"].includes(candidate.detailMode) ? candidate.detailMode : defaults.detailMode,
      mirror: Boolean(candidate.mirror),
      grid: candidate.grid !== false,
    };
  }

  function applyState(candidate) {
    const state = sanitizeState(candidate);
    elements.text.value = state.text;
    elements.glyphWidth.value = state.glyphWidth;
    elements.glyphHeight.value = state.glyphHeight;
    elements.fontStyle.value = state.fontStyle;
    elements.letterSpacing.value = state.letterSpacing;
    elements.lineSpacing.value = state.lineSpacing;
    elements.mirror.checked = state.mirror;
    elements.grid.checked = state.grid;
    const detail = document.querySelector(`input[name="detailMode"][value="${state.detailMode}"]`);
    if (detail) detail.checked = true;
  }

  function currentState() {
    return sanitizeState({
      text: elements.text.value,
      glyphWidth: elements.glyphWidth.value,
      glyphHeight: elements.glyphHeight.value,
      fontStyle: elements.fontStyle.value,
      letterSpacing: elements.letterSpacing.value,
      lineSpacing: elements.lineSpacing.value,
      detailMode: document.querySelector('input[name="detailMode"]:checked')?.value,
      mirror: elements.mirror.checked,
      grid: elements.grid.checked,
    });
  }

  function saveState(state) {
    try {
      localStorage.setItem("blocktype-project-v2", JSON.stringify(state));
    } catch {
      // Storage may be unavailable; generation and export still work.
    }
  }

  function shapePath(context, type, x, y, size) {
    const half = size / 2;
    context.beginPath();
    if (type === core.CELL.BLOCK) {
      context.rect(x, y, size, size);
    } else if (type === core.CELL.SLAB_TOP) {
      context.rect(x, y, size, half);
    } else if (type === core.CELL.SLAB_BOTTOM) {
      context.rect(x, y + half, size, half);
    } else if (type === core.CELL.STAIR_UP_LEFT) {
      context.moveTo(x, y);
      context.lineTo(x + half, y);
      context.lineTo(x + half, y + half);
      context.lineTo(x + size, y + half);
      context.lineTo(x + size, y + size);
      context.lineTo(x, y + size);
    } else if (type === core.CELL.STAIR_UP_RIGHT) {
      context.moveTo(x + half, y);
      context.lineTo(x + size, y);
      context.lineTo(x + size, y + size);
      context.lineTo(x, y + size);
      context.lineTo(x, y + half);
      context.lineTo(x + half, y + half);
    } else if (type === core.CELL.STAIR_DOWN_LEFT) {
      context.moveTo(x, y);
      context.lineTo(x + size, y);
      context.lineTo(x + size, y + half);
      context.lineTo(x + half, y + half);
      context.lineTo(x + half, y + size);
      context.lineTo(x, y + size);
    } else {
      context.moveTo(x, y);
      context.lineTo(x + size, y);
      context.lineTo(x + size, y + size);
      context.lineTo(x + half, y + size);
      context.lineTo(x + half, y + half);
      context.lineTo(x, y + half);
    }
    context.closePath();
  }

  function drawElement(context, type, x, y, size) {
    shapePath(context, type, x, y, size);
    context.fillStyle = "#a7dd3e";
    context.fill();
    context.save();
    shapePath(context, type, x, y, size);
    context.clip();
    const edge = Math.max(1, size * 0.07);
    context.fillStyle = "rgba(236,255,190,0.45)";
    context.fillRect(x, y, size, edge);
    context.fillRect(x, y, edge, size);
    context.fillStyle = "rgba(42,65,10,0.35)";
    context.fillRect(x, y + size - edge, size, edge);
    context.fillRect(x + size - edge, y, edge, size);
    context.restore();
    shapePath(context, type, x + 0.5, y + 0.5, size - 1);
    context.strokeStyle = "rgba(18,27,9,0.58)";
    context.lineWidth = 1;
    context.stroke();
  }

  function drawBlueprint(target, requestedCellSize, forExport) {
    const maxDimension = forExport ? 6000 : 5000;
    const padding = forExport ? 40 : 30;
    let unit = requestedCellSize;
    if (rendered.width && rendered.height) {
      unit = Math.max(2, Math.min(unit, Math.floor((maxDimension - padding * 2) / Math.max(rendered.width, rendered.height))));
    }
    const minimumWidth = forExport ? 320 : Math.max(320, elements.shell.clientWidth - 2);
    const minimumHeight = forExport ? 220 : Math.max(240, elements.shell.clientHeight - 2);
    const cssWidth = Math.max(minimumWidth, rendered.width * unit + padding * 2);
    const cssHeight = Math.max(minimumHeight, rendered.height * unit + padding * 2);
    const ratio = forExport ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    target.width = Math.round(cssWidth * ratio);
    target.height = Math.round(cssHeight * ratio);
    target.style.width = `${cssWidth}px`;
    target.style.height = `${cssHeight}px`;
    const context = target.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#0c100d";
    context.fillRect(0, 0, cssWidth, cssHeight);

    if (!rendered.width || !rendered.counts.total) return;
    const originX = Math.floor((cssWidth - rendered.width * unit) / 2);
    const originY = Math.floor((cssHeight - rendered.height * unit) / 2);
    rendered.matrix.forEach((row, rowIndex) => row.forEach((type, columnIndex) => {
      if (type) drawElement(context, type, originX + columnIndex * unit, originY + rowIndex * unit, unit);
    }));

    if (elements.grid.checked && unit >= 5) {
      context.beginPath();
      for (let x = 0; x <= rendered.width; x += 1) {
        context.moveTo(originX + x * unit, originY);
        context.lineTo(originX + x * unit, originY + rendered.height * unit);
      }
      for (let y = 0; y <= rendered.height; y += 1) {
        context.moveTo(originX, originY + y * unit);
        context.lineTo(originX + rendered.width * unit, originY + y * unit);
      }
      context.strokeStyle = "rgba(6,10,7,0.38)";
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function setExportDisabled(disabled) {
    $("downloadPngButton").disabled = disabled;
  }

  function render() {
    renderFrame = undefined;
    const state = currentState();
    rendered = core.renderText(state.text, state);
    const count = Array.from(elements.text.value).length;
    elements.charCount.textContent = `${count} / 160`;
    elements.size.textContent = `${rendered.width} × ${rendered.height} блоков`;
    elements.blocks.textContent = rendered.counts.blocks.toLocaleString("ru-RU");
    elements.slabs.textContent = rendered.counts.slabs.toLocaleString("ru-RU");
    elements.stairs.textContent = rendered.counts.stairs.toLocaleString("ru-RU");
    elements.total.textContent = rendered.counts.total.toLocaleString("ru-RU");
    elements.empty.hidden = Boolean(rendered.counts.total);
    elements.canvas.hidden = !rendered.counts.total;
    elements.canvas.setAttribute("aria-label", `Схема размером ${rendered.width} на ${rendered.height} блоков, элементов ${rendered.counts.total}`);
    elements.unsupported.hidden = rendered.unsupported.length === 0;
    elements.unsupported.textContent = rendered.unsupported.length ? `Заменены на ?: ${rendered.unsupported.join(" ")}` : "";
    setExportDisabled(!rendered.counts.total);
    saveState(state);
    if (rendered.counts.total) {
      drawBlueprint(elements.canvas, cellSize, false);
      if (!initialFitDone) {
        initialFitDone = true;
        requestAnimationFrame(fitPreview);
      }
    }
  }

  function scheduleRender() {
    if (renderFrame) cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(render);
  }

  function fitPreview() {
    if (!rendered.width || !rendered.height) return;
    const availableWidth = Math.max(260, elements.shell.clientWidth - 70);
    const availableHeight = Math.max(240, elements.shell.clientHeight - 70);
    cellSize = Math.max(4, Math.min(28, Math.floor(Math.min(availableWidth / rendered.width, availableHeight / rendered.height))));
    drawBlueprint(elements.canvas, cellSize, false);
    elements.shell.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }

  function changeZoom(delta) {
    cellSize = Math.max(4, Math.min(36, cellSize + delta));
    drawBlueprint(elements.canvas, cellSize, false);
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 2400);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  applyState(readStoredState());
  document.querySelectorAll("input, textarea, select").forEach((control) => {
    control.addEventListener("input", scheduleRender);
    control.addEventListener("change", () => {
      if (control.type === "number") control.value = currentState()[control.id.replace("Input", "")];
      scheduleRender();
    });
  });

  elements.text.addEventListener("input", () => {
    const lines = elements.text.value.replace(/\r\n?/g, "\n").split("\n");
    if (lines.length > 6) {
      elements.text.value = lines.slice(0, 6).join("\n");
      showToast("Не больше 6 строк");
    }
  });

  $("resetButton").addEventListener("click", () => {
    applyState(defaults);
    history.replaceState(null, "", `${location.pathname}${location.search}`);
    cellSize = 20;
    initialFitDone = false;
    scheduleRender();
  });
  $("zoomOutButton").addEventListener("click", () => changeZoom(-3));
  $("zoomInButton").addEventListener("click", () => changeZoom(3));
  $("fitButton").addEventListener("click", fitPreview);

  $("downloadPngButton").addEventListener("click", () => {
    const exportCanvas = document.createElement("canvas");
    drawBlueprint(exportCanvas, 28, true);
    exportCanvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, core.safeFilename(elements.text.value, "png"));
      showToast("PNG скачан");
    }, "image/png");
  });

  document.addEventListener("keydown", (event) => {
    const editing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (editing) return;
    if (event.key === "+" || event.key === "=") changeZoom(3);
    if (event.key === "-") changeZoom(-3);
    if (event.key === "0") fitPreview();
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }

  render();
})();
