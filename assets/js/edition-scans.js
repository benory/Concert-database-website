(function () {
  "use strict";
  const DB = window.ConcertDB;
  if (!DB) return;
  let previews;
  let request = 0;
  let active;

  function restoreProgram(options = {}) {
    if (!active) return;
    const state = active;
    active = null;
    ++request;
    state.observer?.disconnect();
    state.header.remove();
    state.viewport.remove();
    state.extraZoom?.remove();
    delete state.host.dataset.editionScan;
    state.host.classList.remove("is-edition-score");
    state.original.hidden = state.snapshot.hidden;
    if (state.label) state.label.textContent = state.snapshot.label;
    if (state.openPdf) {
      state.openPdf.href = state.snapshot.pdf;
      state.openPdf.hidden = state.snapshot.pdfHidden;
    }
    if (state.zoomControls) state.zoomControls.hidden = state.snapshot.zoomHidden;
    state.snapshot.buttons.forEach(({ button, hidden, disabled }) => { button.hidden = hidden; button.disabled = disabled; });
    state.host.setAttribute("aria-label", state.snapshot.ariaLabel);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (active) return;
      state.original.scrollTop = state.snapshot.top;
      state.original.scrollLeft = state.snapshot.left;
    }));
    if (options.focus !== false) {
      if (state.opener.offsetParent) state.opener.focus({ preventScroll: true });
      else state.original.focus({ preventScroll: true });
    }
  }

  function updatePageCount(state) {
    if (active !== state || !state.images?.length) return;
    const viewport = state.viewport;
    const edge = viewport.getBoundingClientRect().top + Math.min(100, viewport.clientHeight / 3);
    const atEnd = viewport.scrollHeight > viewport.clientHeight + 2 && viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2;
    let current = atEnd ? state.images.length - 1 : state.images.findIndex(({ shell }) => shell.getBoundingClientRect().bottom > edge);
    if (current < 0) current = state.images.length - 1;
    state.label.textContent = `Page ${current + 1} of ${state.images.length}`;
  }

  function layout(state, keepPosition = true) {
    if (active !== state || !state.images?.length) return;
    const viewport = state.viewport;
    const style = getComputedStyle(viewport);
    const width = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width <= 0 || height <= 0) return;
    const previous = keepPosition && viewport.scrollHeight ? viewport.scrollTop / viewport.scrollHeight : 0;
    const sideways = state.rotation === 90 || state.rotation === 270;
    let widest = width;
    state.images.forEach(({ image, shell, page }) => {
      const fit = Math.min(width / (sideways ? page.pixel_height : page.pixel_width), height / (sideways ? page.pixel_width : page.pixel_height));
      const w = page.pixel_width * fit * state.zoom;
      const h = page.pixel_height * fit * state.zoom;
      image.style.width = `${w}px`;
      image.style.height = `${h}px`;
      image.style.transform = ({ 0: "none", 90: `translateX(${h}px) rotate(90deg)`, 180: `translate(${w}px, ${h}px) rotate(180deg)`, 270: `translateY(${w}px) rotate(270deg)` })[state.rotation];
      shell.style.width = `${sideways ? h : w}px`;
      shell.style.height = `${sideways ? w : h}px`;
      widest = Math.max(widest, sideways ? h : w);
    });
    state.pages.style.width = `${widest}px`;
    viewport.scrollTop = previous * viewport.scrollHeight;
    state.host.querySelectorAll('[data-scan-action="zoom-in"]').forEach((button) => { button.disabled = state.zoom >= 3; });
    state.host.querySelectorAll('[data-scan-action="zoom-out"]').forEach((button) => { button.disabled = state.zoom <= 0.4; });
    updatePageCount(state);
  }

  function controls(state, action) {
    if (action === "fullscreen") { state.host.requestFullscreen?.(); return; }
    if (action === "zoom-in") state.zoom = Math.min(3, Math.round((state.zoom + 0.2) * 10) / 10);
    if (action === "zoom-out") state.zoom = Math.max(0.4, Math.round((state.zoom - 0.2) * 10) / 10);
    if (action === "rotate") state.rotation = (state.rotation + 90) % 360;
    layout(state);
  }

  async function openScore(link, host, original) {
    const inherited = active?.host === host ? active.snapshot : null;
    restoreProgram({ focus: false });
    const ticket = ++request;
    const label = host.querySelector("#scan-page-label");
    const openPdf = host.querySelector("[data-open-pdf]");
    const zoomControls = host.querySelector(".scan-zoom-controls");
    const snapshot = inherited || {
      hidden: original.hidden, top: original.scrollTop, left: original.scrollLeft,
      label: label?.textContent, pdf: openPdf?.href, pdfHidden: openPdf?.hidden,
      zoomHidden: zoomControls?.hidden, ariaLabel: host.getAttribute("aria-label") || "Program preview",
      buttons: Array.from(host.querySelectorAll("[data-scan-action]"), (button) => ({ button, hidden: button.hidden, disabled: button.disabled })),
    };
    const header = document.createElement("div");
    header.className = "edition-inline-header";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "edition-back-program";
    back.textContent = "← Back to program";
    back.addEventListener("click", () => restoreProgram());
    const title = document.createElement("span");
    title.className = "edition-inline-title";
    title.textContent = "Loading score…";
    header.append(back, title);
    const viewport = document.createElement("div");
    viewport.className = "scan-stage edition-score-stage";
    viewport.tabIndex = 0;
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", "Score pages; scroll or drag to read further pages");
    viewport.setAttribute("aria-busy", "true");
    original.before(header, viewport);
    original.hidden = true;
    host.dataset.editionScan = link.dataset.editionScan;
    host.classList.add("is-edition-score");
    host.setAttribute("aria-label", "Edition score viewer");
    const state = { host, original, snapshot, header, viewport, label, openPdf, zoomControls, opener: link, zoom: 1, rotation: 0 };
    active = state;
    if (!label) {
      state.label = document.createElement("output");
      state.label.className = "edition-inline-page-count";
      state.label.setAttribute("aria-live", "polite");
      const pdf = document.createElement("a");
      pdf.href = link.href;
      pdf.textContent = "Open full PDF ↗";
      pdf.target = "_blank";
      pdf.rel = "noopener";
      header.append(state.label, pdf);
    }
    state.label.textContent = "Loading score…";
    if (openPdf) { openPdf.href = link.href; openPdf.hidden = false; }
    if (zoomControls) zoomControls.hidden = false;
    snapshot.buttons.forEach(({ button }) => { button.hidden = false; });
    const mobileScan = document.querySelector('[data-record-view="scan"]');
    if (mobileScan && matchMedia("(max-width: 850px)").matches) mobileScan.click();
    try {
      const database = await DB.loadData();
      const scan = database.editionScansById.get(link.dataset.editionScan);
      if (!scan || scan.suppress || !scan.scan_url) throw new Error("This edition scan is not available.");
      if (active !== state || ticket !== request) return;
      const edition = database.editionsById.get(scan.edition_id);
      const program = database.programs.find((entry) => entry.piece_id === link.dataset.editionProgram);
      const composer = program?.composer_credits?.map((credit) => database.composersById.get(credit.id)?.name || credit.canonicalName || credit.name).filter(Boolean).join("; ")
        || edition?.author || scan.composer_name || "";
      title.replaceChildren();
      if (composer) title.append(document.createTextNode(`${composer}, `));
      const work = document.createElement("cite");
      work.textContent = scan.title || "Edition score";
      title.append(work);
      if (edition) {
        let fullCitation = window.ConcertBibliography.note(edition, scan.printed_pages);
        const author = String(edition.author || "").replace(/<\/?i>/gi, "").trim();
        // The composer's name already leads the caption when also credited as the edition's author.
        if (author && DB.normalize(author) === DB.normalize(composer) && fullCitation.startsWith(`${author}, `)) {
          fullCitation = fullCitation.slice(author.length + 2);
        }
        title.append(document.createTextNode(" in "));
        window.ConcertProgramDetails.appendWithCitations(title, fullCitation, window.ConcertBibliography.titles(edition));
      }
      if (!previews) previews = fetch(DB.path("/assets/data/edition-scan-previews.json")).then((response) => {
        if (!response.ok) throw new Error("Score images could not be loaded. Use Open full PDF instead.");
        return response.json();
      }).catch((error) => { previews = null; throw error; });
      const manifest = await previews;
      if (active !== state || ticket !== request) return;
      const preview = manifest.find((entry) => entry.id === scan.id);
      if (!preview?.pages?.length) throw new Error("Score images are not available. Use Open full PDF instead.");
      state.pages = document.createElement("div");
      state.pages.className = "edition-inline-pages";
      state.images = preview.pages.map((page, index) => {
        const shell = document.createElement("figure");
        shell.className = "edition-inline-page";
        const image = document.createElement("img");
        image.alt = `${scan.title || "Score"}, page ${index + 1} of ${preview.pages.length}`;
        image.width = page.pixel_width;
        image.height = page.pixel_height;
        image.loading = index ? "lazy" : "eager";
        image.decoding = "async";
        image.draggable = false;
        image.src = DB.path(page.url);
        shell.append(image);
        state.pages.append(shell);
        return { image, shell, page };
      });
      viewport.append(state.pages);
      if (!zoomControls) {
        state.extraZoom = document.createElement("div");
        state.extraZoom.className = "scan-zoom-controls edition-preview-zoom";
        for (const [action, symbol] of [["zoom-in", "+"], ["zoom-out", "−"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = `scan-zoom-button scan-${action}`;
          button.dataset.scanAction = action;
          button.setAttribute("aria-label", action === "zoom-in" ? "Zoom in on score" : "Zoom out of score");
          button.textContent = symbol;
          state.extraZoom.append(button);
        }
        host.append(state.extraZoom);
      }
      layout(state, false);
      if ("ResizeObserver" in window) {
        state.observer = new ResizeObserver(() => layout(state));
        state.observer.observe(viewport);
      }
      viewport.addEventListener("scroll", () => updatePageCount(state), { passive: true });
      let pan;
      viewport.addEventListener("pointerdown", (event) => {
        if (event.button || !event.isPrimary || event.pointerType === "touch" || event.target.tagName !== "IMG") return;
        pan = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add("is-panning");
        event.preventDefault();
      });
      viewport.addEventListener("pointermove", (event) => {
        if (!pan || pan.id !== event.pointerId) return;
        viewport.scrollLeft = pan.left - event.clientX + pan.x;
        viewport.scrollTop = pan.top - event.clientY + pan.y;
      });
      const finishPan = () => { pan = null; viewport.classList.remove("is-panning"); };
      viewport.addEventListener("pointerup", finishPan);
      viewport.addEventListener("pointercancel", finishPan);
      viewport.addEventListener("keydown", (event) => {
        if (event.key === "+" || event.key === "=") { controls(state, "zoom-in"); event.preventDefault(); }
        if (event.key === "-") { controls(state, "zoom-out"); event.preventDefault(); }
      });
      viewport.focus({ preventScroll: true });
    } catch (error) {
      if (active !== state) return;
      const message = document.createElement("p");
      message.setAttribute("role", "alert");
      message.textContent = error.message;
      viewport.append(message);
      state.label.textContent = "Edition score";
    } finally { if (active === state) viewport.removeAttribute("aria-busy"); }
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-edition-scan]");
    if (link && !event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      const host = document.getElementById("program-scan") || document.getElementById("concert-program-preview");
      const original = host?.querySelector(".scan-stage:not(.edition-score-stage), .concert-program-preview-stage");
      if (host && original) { event.preventDefault(); openScore(link, host, original); }
      return;
    }
    const button = event.target.closest("[data-scan-action]");
    if (active && button && active.host.contains(button)) controls(active, button.dataset.scanAction);
  });
  window.ConcertEditionScans = { restoreProgram };
}());
