(function () {
  "use strict";

  const DB = window.ConcertDB;
  const { appendWithCitations, displayProgramReferences, displayComposerCredits, displayPeople } = window.ConcertProgramDetails;
  const detail = document.getElementById("program-detail");
  if (!DB || !detail) return;

  const params = new URLSearchParams(window.location.search);
  const concertId = DB.programId(params.get("id") || decodeURIComponent(window.location.hash.replace(/^#/, "")));

  function fillField(name, value) {
    document.querySelectorAll(`[data-program-field="${name}"]`).forEach((node) => {
      node.textContent = value || "—";
      if (node.tagName === "TIME" && value) node.setAttribute("datetime", value);
    });
  }

  function displayProgramItems(concert, database) {
    const body = document.getElementById("program-order");
    const template = document.getElementById("program-order-row-template");
    if (!body) return;
    const fragment = document.createDocumentFragment();

    concert.programs.forEach((program, index) => {
      let row;
      if (template && template.content) {
        const cloned = template.content.cloneNode(true);
        row = cloned.querySelector("tr");
      } else {
        row = document.createElement("tr");
        row.innerHTML = '<td class="item-number" data-item-number></td><td><a data-piece-link data-item-title></a><div class="program-item-references" data-item-references hidden></div></td><td><span data-composer-credit></span></td>';
      }

      row.querySelector("[data-item-number]").textContent = program.order || index + 1;
      const piece = row.querySelector("[data-piece-link]");
      piece.textContent = program.work_name || program.standardized_work_name || "Untitled work";
      piece.href = DB.pieceUrl(program);
      displayProgramReferences(row.querySelector("[data-item-references]"), program, database);

      displayComposerCredits(row.querySelector("[data-composer-credit]"), program, database);
      fragment.append(row);
    });

    if (!concert.programs.length) {
      const row = document.createElement("tr");
      row.innerHTML = '<td colspan="3" class="table-empty">The program order has not yet been entered.</td>';
      fragment.append(row);
    }
    body.replaceChildren(fragment);
  }

  function displayArchiveSources(concert) {
    const container = document.getElementById("program-source");
    if (!container) return;
    const references = concert.archive_references || [];
    if (!references.length) {
      container.textContent = "Source information not yet recorded.";
      return;
    }

    const fragment = document.createDocumentFragment();
    references.forEach((reference) => {
      const row = document.createElement("div");
      row.className = "archive-source-entry";
      let label = "";
      let citeTitles = [];
      if (reference.id.startsWith("ARC:")) {
        label = reference.authority?.name || DB.displayIdentifier(reference.id);
      } else if (reference.id.startsWith("BIB:")) {
        label = reference.authority ? window.ConcertBibliography.note(reference.authority, reference.signature) : DB.displayIdentifier(reference.id);
        citeTitles = window.ConcertBibliography.titles(reference.authority);
      }

      if (label) {
        const bibliography = reference.id.startsWith("BIB:");
        const name = document.createElement(bibliography ? "span" : "strong");
        name.className = bibliography ? "archive-source-bibliography bibliography-entry" : "archive-source-name";
        appendWithCitations(name, label, citeTitles);
        row.append(name);
      }
      if (reference.signature && !(reference.id.startsWith("BIB:") && reference.authority)) {
        if (label) row.append(document.createTextNode(", "));
        const signature = document.createElement("span");
        signature.className = "archive-source-signature";
        signature.textContent = reference.signature;
        row.append(signature);
      }
      fragment.append(row);
    });
    container.replaceChildren(fragment);
  }

  function displaySourceUrl(concert) {
    const section = document.getElementById("program-source-url-section");
    const container = document.getElementById("program-source-url");
    if (!section || !container) return;

    container.replaceChildren();
    section.hidden = true;
    const value = String(concert.externally_hosted_image || "").trim();
    let url;
    try { url = new URL(value); } catch (_) { return; }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return;

    const link = document.createElement("a");
    link.href = url.href;
    link.textContent = value;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    container.append(link);
    section.hidden = false;
  }

  function displayImageSource(concert, database) {
    const section = document.getElementById("program-image-source-section");
    const container = document.getElementById("program-image-source");
    if (!section || !container) return;

    const reference = String(concert.image_source || "").trim();
    if (String(concert.image_permissions || "").toLowerCase() !== "yes" || !reference) {
      container.textContent = "";
      section.hidden = true;
      return;
    }

    let label = reference;
    let imageSource;
    if (reference.startsWith("ARC:")) {
      const archive = database.archivesById.get(reference);
      imageSource = archive;
      label = String(archive?.short_name || "").trim() || archive?.name || DB.displayIdentifier(reference) || reference;
    } else if (/^(?:BIB|EDN):/.test(reference)) {
      const edition = database.editionsById.get(reference);
      imageSource = edition;
      label = String(edition?.container_title || "").trim() || String(edition?.article_title || "").trim()
        || DB.displayIdentifier(reference) || reference;
    }

    const rights = String(imageSource?.rights || "").trim();
    const credit = String(label || "").trim().replace(/[.]+$/, "");
    const creditName = document.createElement(reference.startsWith("ARC:") ? "strong" : "span");
    appendWithCitations(creditName, credit, /^(?:BIB|EDN):/.test(reference) ? [credit] : []);
    container.replaceChildren(
      document.createTextNode(reference.startsWith("ARC:")
        ? (rights ? "Image from " : "Image reproduced by permission of ")
        : "Image reproduced from "),
      creditName,
      document.createTextNode("."),
    );
    if (rights) {
      const rightsRow = document.createElement("div");
      rightsRow.className = "image-rights";
      rightsRow.append(document.createTextNode("Rights: "));

      let rightsUrl;
      try {
        const candidate = new URL(imageSource.rights_url);
        if (["http:", "https:"].includes(candidate.protocol) && !candidate.username && !candidate.password) {
          rightsUrl = candidate;
        }
      } catch (_) { /* Display the statement without a link when no valid URL is supplied. */ }

      const rightsLabel = document.createElement(rightsUrl ? "a" : "span");
      rightsLabel.className = "image-rights-link";
      if (rightsUrl) {
        rightsLabel.href = rightsUrl.href;
        rightsLabel.target = "_blank";
        rightsLabel.rel = "noopener noreferrer";
        const creativeCommons = ["creativecommons.org", "www.creativecommons.org"].includes(rightsUrl.hostname)
          && /^\/(?:licenses\/(?:by|by-sa|by-nd|by-nc|by-nc-sa|by-nc-nd)|publicdomain\/zero)\/\d+(?:\.\d+)?(?:\/|$)/.test(rightsUrl.pathname);
        if (creativeCommons) {
          rightsLabel.rel = "license noopener noreferrer";
          const icon = document.createElement("img");
          icon.src = DB.path("/assets/images/creative-commons.svg");
          icon.alt = "";
          icon.width = 22;
          icon.height = 22;
          icon.className = "image-rights-cc-icon";
          rightsLabel.append(icon);
        }
      }
      rightsLabel.append(document.createTextNode(rights));
      rightsRow.append(rightsLabel);
      container.append(rightsRow);
    }
    section.hidden = false;
  }

  function displayScan(concert, database) {
    const panel = document.getElementById("program-scan");
    const stage = panel && panel.querySelector(".scan-stage");
    const image = document.getElementById("program-scan-image");
    const empty = document.getElementById("scan-empty");
    const label = document.getElementById("scan-page-label");
    const openPdf = panel?.querySelector("[data-open-pdf]");
    const zoomControls = panel?.querySelector(".scan-zoom-controls");
    if (!panel || !stage || !image || !empty) return;

    const source = concert.image_permissions === "yes"
      ? (concert.scan_url || concert.image_url || concert.externally_hosted_image)
      : null;
    if (!source) {
      empty.innerHTML = "<p>A program scan is not available for this record.</p>";
      return;
    }

    let scale = 1;
    let rotation = 0;
    let imageShell;
    let layoutFrame;
    let resizeObserver;
    let pan;
    let offsetX = 0;
    let offsetY = 0;
    let imageBounds;
    let pageImages = [];
    let pageList;
    let activePage = 1;
    let pageLabelFrame;

    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const paged = stage.classList.contains("is-multipage-viewer");
      if (paged) {
        // Touch scrolling remains native; mouse dragging pans the page stack.
        if (event.pointerType === "touch" || !event.target.classList.contains("scan-page-image")) return;
      } else if (image.hidden || event.target !== image) return;
      pan = {
        paged,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: paged ? stage.scrollLeft : offsetX,
        top: paged ? stage.scrollTop : offsetY,
      };
      stage.setPointerCapture(event.pointerId);
      stage.classList.add("is-panning");
      stage.focus({ preventScroll: true });
      event.preventDefault();
    });

    stage.addEventListener("pointermove", (event) => {
      if (!pan || event.pointerId !== pan.pointerId) return;
      if (pan.paged) {
        stage.scrollLeft = pan.left - (event.clientX - pan.x);
        stage.scrollTop = pan.top - (event.clientY - pan.y);
        return;
      }
      offsetX = pan.left + (event.clientX - pan.x);
      offsetY = pan.top + (event.clientY - pan.y);
      positionImage();
    });

    function finishPan(event) {
      if (!pan || event.pointerId !== pan.pointerId) return;
      pan = null;
      stage.classList.remove("is-panning");
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    }

    stage.addEventListener("pointerup", finishPan);
    stage.addEventListener("pointercancel", finishPan);
    stage.addEventListener("lostpointercapture", finishPan);

    // Pan the image itself, not scrollbar overflow, so fit-size images move too.
    function positionImage() {
      if (!imageBounds || !imageShell) return;
      const { width, height, availableWidth, availableHeight, baseX, baseY, paddingX, paddingY } = imageBounds;
      const visibleWidth = Math.min(80, width, availableWidth);
      const visibleHeight = Math.min(80, height, availableHeight);
      // Keep a small part of the image reachable if it is dragged towards an edge.
      offsetX = Math.max(visibleWidth - width - baseX, Math.min(availableWidth - visibleWidth - baseX, offsetX));
      offsetY = Math.max(visibleHeight - height - baseY, Math.min(availableHeight - visibleHeight - baseY, offsetY));
      imageShell.style.left = `${paddingX + baseX + offsetX}px`;
      imageShell.style.top = `${paddingY + baseY + offsetY}px`;
    }

    stage.addEventListener("wheel", (event) => {
      if (!stage.classList.contains("is-image-viewer") || !imageBounds || event.ctrlKey) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? imageBounds.availableHeight : 1;
      offsetX -= event.deltaX * unit;
      offsetY -= event.deltaY * unit;
      positionImage();
      event.preventDefault();
    }, { passive: false });

    stage.addEventListener("keydown", (event) => {
      if (event.target !== stage || !stage.classList.contains("is-image-viewer") || !imageBounds) return;
      const movement = {
        ArrowLeft: [40, 0], ArrowRight: [-40, 0],
        ArrowUp: [0, 40], ArrowDown: [0, -40],
        PageUp: [0, imageBounds.availableHeight * 0.8],
        PageDown: [0, -imageBounds.availableHeight * 0.8],
      }[event.key];
      if (event.key === "Home") offsetX = offsetY = 0;
      else if (movement) { offsetX += movement[0]; offsetY += movement[1]; }
      else return;
      positionImage();
      event.preventDefault();
    });

    function stageContentWidth() {
      const style = window.getComputedStyle(stage);
      return stage.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    }

    function stageContentHeight() {
      const style = window.getComputedStyle(stage);
      return stage.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
    }

    function renderImageLayout() {
      if (panel.dataset.editionScan) return;
      layoutFrame = null;
      const availableWidth = stageContentWidth();
      const availableHeight = stageContentHeight();
      if (!imageShell || image.hidden || !image.naturalWidth || availableWidth <= 0 || availableHeight <= 0) return;
      const sideways = rotation === 90 || rotation === 270;
      const fitScale = Math.min(
        availableWidth / (sideways ? image.naturalHeight : image.naturalWidth),
        availableHeight / (sideways ? image.naturalWidth : image.naturalHeight)
      );
      const targetWidth = Math.max(1, image.naturalWidth * fitScale * scale);
      const targetHeight = Math.max(1, image.naturalHeight * fitScale * scale);
      const shellWidth = sideways ? targetHeight : targetWidth;
      const shellHeight = sideways ? targetWidth : targetHeight;
      image.style.width = `${targetWidth}px`;
      image.style.height = `${targetHeight}px`;
      image.style.transform = ({
        0: "none",
        90: `translateX(${targetHeight}px) rotate(90deg)`,
        180: `translate(${targetWidth}px, ${targetHeight}px) rotate(180deg)`,
        270: `translateY(${targetWidth}px) rotate(270deg)`,
      })[rotation];
      imageShell.style.width = `${shellWidth}px`;
      imageShell.style.height = `${shellHeight}px`;
      const style = window.getComputedStyle(stage);
      imageBounds = {
        width: shellWidth, height: shellHeight, availableWidth, availableHeight,
        baseX: Math.max(0, (availableWidth - shellWidth) / 2),
        baseY: Math.max(0, (availableHeight - shellHeight) / 2),
        paddingX: parseFloat(style.paddingLeft) || 0,
        paddingY: parseFloat(style.paddingTop) || 0,
      };
      positionImage();
    }

    function scheduleImageLayout() {
      window.cancelAnimationFrame(layoutFrame);
      layoutFrame = window.requestAnimationFrame(pageList ? renderPageLayouts : renderImageLayout);
    }

    function updatePageLabel() {
      if (panel.dataset.editionScan) return;
      pageLabelFrame = null;
      const stageTop = stage.getBoundingClientRect().top;
      const readingLine = stageTop + Math.min(102, stage.clientHeight / 3);
      const atEnd = stage.scrollHeight > stage.clientHeight + 2
        && stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      const current = atEnd ? pageImages[pageImages.length - 1]
        : pageImages.find(({ shell }) => shell.getBoundingClientRect().bottom > readingLine)
          || pageImages[pageImages.length - 1];
      if (!current) return;
      activePage = current.page;
      if (label) label.textContent = `Page ${activePage} of ${pageImages.length}`;
    }

    function renderPageLayouts() {
      if (panel.dataset.editionScan) return;
      layoutFrame = null;
      const availableWidth = stageContentWidth();
      const availableHeight = stageContentHeight();
      if (!pageList || availableWidth <= 0 || availableHeight <= 0) return;
      const anchor = pageImages[activePage - 1];
      const previousHeight = anchor.shell.getBoundingClientRect().height;
      const fraction = previousHeight
        ? (stage.getBoundingClientRect().top - anchor.shell.getBoundingClientRect().top) / previousHeight : 0;
      const sideways = rotation === 90 || rotation === 270;
      let widest = availableWidth;
      pageImages.forEach(({ shell, node, pixelWidth, pixelHeight }) => {
        const fitScale = Math.min(
          availableWidth / (sideways ? pixelHeight : pixelWidth),
          availableHeight / (sideways ? pixelWidth : pixelHeight),
        );
        const width = pixelWidth * fitScale * scale;
        const height = pixelHeight * fitScale * scale;
        const shellWidth = sideways ? height : width;
        const shellHeight = sideways ? width : height;
        node.style.width = `${width}px`;
        node.style.height = `${height}px`;
        node.style.transform = ({
          0: "none",
          90: `translateX(${height}px) rotate(90deg)`,
          180: `translate(${width}px, ${height}px) rotate(180deg)`,
          270: `translateY(${width}px) rotate(270deg)`,
        })[rotation];
        shell.style.width = `${shellWidth}px`;
        shell.style.height = `${shellHeight}px`;
        widest = Math.max(widest, shellWidth);
      });
      pageList.style.width = `${widest}px`;
      if (previousHeight) {
        stage.scrollTop += anchor.shell.getBoundingClientRect().top - stage.getBoundingClientRect().top
          + fraction * anchor.shell.getBoundingClientRect().height;
      }
      updatePageLabel();
    }

    function showProgramPages(pages) {
      pageList = document.createElement("div");
      pageList.className = "scan-pages";
      pageImages = pages.map((page, index) => {
        const shell = document.createElement("figure");
        shell.className = "scan-page-shell";
        shell.dataset.scanPage = index + 1;
        shell.setAttribute("aria-label", `Page ${index + 1} of ${pages.length}`);
        const node = index === 0 ? image : document.createElement("img");
        node.className = "scan-page-image";
        node.hidden = false;
        node.alt = `Page ${index + 1} of the program for ${concert.title || concert.id}`;
        node.loading = index === 0 ? "eager" : "lazy";
        node.decoding = "async";
        node.draggable = false;
        node.addEventListener("error", () => {
          node.hidden = true;
          const message = document.createElement("p");
          message.className = "scan-page-error";
          message.textContent = `Page ${index + 1} could not be loaded. `;
          const link = document.createElement("a");
          link.textContent = "Open full PDF";
          link.href = source;
          link.target = "_blank";
          link.rel = "noopener";
          message.append(link);
          shell.append(message);
        }, { once: true });
        node.src = DB.path(page.url);
        shell.append(node);
        pageList.append(shell);
        return { shell, node, page: index + 1, pixelWidth: page.pixel_width, pixelHeight: page.pixel_height };
      });
      stage.classList.add("is-multipage-viewer");
      stage.setAttribute("aria-label", "Program pages; scroll to read further pages or drag an image to move");
      stage.replaceChildren(pageList);
      if (zoomControls) zoomControls.hidden = false;
      resizeObserver = "ResizeObserver" in window ? new ResizeObserver(scheduleImageLayout) : null;
      resizeObserver?.observe(stage);
      stage.addEventListener("scroll", () => {
        window.cancelAnimationFrame(pageLabelFrame);
        pageLabelFrame = window.requestAnimationFrame(updatePageLabel);
      }, { passive: true });
      scheduleImageLayout();
    }

    function configurePdfLink() {
      if (!openPdf) return;
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      openPdf.replaceChildren(document.createTextNode("Open full PDF "), arrow);
      openPdf.href = source;
      openPdf.hidden = false;
    }

    function showPdfFallback() {
      stage.classList.remove("is-image-viewer");
      imageBounds = null;
      if (zoomControls) zoomControls.hidden = true;
      resizeObserver?.disconnect();
      window.cancelAnimationFrame(layoutFrame);
      const frame = document.createElement("iframe");
      frame.className = "program-scan-frame";
      frame.src = source;
      frame.title = `Program scan for ${concert.title || concert.id}`;
      frame.setAttribute("allowfullscreen", "");
      stage.replaceChildren(frame);
      panel.querySelectorAll('[data-scan-action]:not([data-scan-action="fullscreen"])')
        .forEach((button) => { button.hidden = true; });
      if (label) label.textContent = "Program scan";
    }

    function showResponsiveImage(imageSource, pageCount, pdfPreview) {
      imageShell = document.createElement("div");
      imageShell.className = "scan-image-shell";
      imageShell.hidden = true;
      imageShell.append(image);
      stage.replaceChildren(imageShell, empty);
      image.alt = pdfPreview
        ? `First-page preview of the program scan for ${concert.title || concert.id}`
        : `Program scan for ${concert.title || concert.id}`;
      image.decoding = "async";
      image.draggable = false;
      image.addEventListener("load", () => {
        stage.classList.add("is-image-viewer");
        image.hidden = false;
        imageShell.hidden = false;
        empty.hidden = true;
        if (zoomControls) zoomControls.hidden = false;
        if (label && !panel.dataset.editionScan) label.textContent = pdfPreview
          ? `Page 1${pageCount ? ` of ${pageCount.toLocaleString()}` : ""}`
          : "Program scan";
        scheduleImageLayout();
      }, { once: true });
      image.addEventListener("error", () => {
        if (zoomControls) zoomControls.hidden = true;
        if (pdfPreview) {
          showPdfFallback();
          return;
        }
        imageShell.hidden = true;
        empty.hidden = false;
        empty.innerHTML = `<p>The scan cannot be displayed inline.</p><a class="button-link" href="${DB.escapeHtml(source)}" target="_blank" rel="noopener">Open the digitized source <span aria-hidden="true">↗</span></a>`;
      }, { once: true });
      resizeObserver = "ResizeObserver" in window ? new ResizeObserver(scheduleImageLayout) : null;
      resizeObserver?.observe(stage);
      image.src = imageSource;
    }

    if (/\.pdf(?:$|[?#])/i.test(source)) {
      const preview = database.programPreviewsById.get(concert.id);
      configurePdfLink(preview?.page_count);
      if (preview?.page_count > 1 && preview.pages?.length === preview.page_count) showProgramPages(preview.pages);
      else if (preview?.page_count > 1) showPdfFallback();
      else if (preview?.preview_url) showResponsiveImage(DB.path(preview.preview_url), preview.page_count, true);
      else showPdfFallback();
    } else {
      showResponsiveImage(source, null, false);
    }

    panel.querySelectorAll("[data-scan-action]").forEach((button) => button.addEventListener("click", () => {
      if (panel.dataset.editionScan) return;
      const action = button.dataset.scanAction;
      if (action === "zoom-in") scale = Math.min(3, scale + 0.2);
      if (action === "zoom-out") scale = Math.max(0.4, scale - 0.2);
      if (action === "rotate") rotation = (rotation + 90) % 360;
      if (action === "zoom-in" || action === "zoom-out" || action === "rotate") {
        offsetX = offsetY = 0;
        if (!pageList) {
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        }
      }
      panel.querySelector('[data-scan-action="zoom-in"]').disabled = scale >= 3 - 1e-6;
      panel.querySelector('[data-scan-action="zoom-out"]').disabled = scale <= 0.4 + 1e-6;
      if (action === "fullscreen" && panel.requestFullscreen) panel.requestFullscreen();
      scheduleImageLayout();
    }));
  }

  function setupRecordActions(concert) {
    // Reuse the displayed, authority-resolved sources (including bibliography
    // entries) so citations have the same archive names and paired signatures.
    const archivalSources = Array.from(document.querySelectorAll("#program-source .archive-source-entry"),
      (row, index) => ({ id: concert.archive_references[index]?.id || "", label: row.textContent.trim() }));
    window.ConcertRecordActions.setup(concert, { archivalSources });
    window.ConcertCorrections.setup(concert);
    document.querySelectorAll("[data-record-view]").forEach((button) => button.addEventListener("click", () => {
      const view = button.dataset.recordView;
      detail.dataset.mobileView = view;
      document.querySelectorAll("[data-record-view]").forEach((candidate) => {
        const active = candidate === button;
        candidate.classList.toggle("is-active", active);
        candidate.setAttribute("aria-pressed", String(active));
      });
    }));
  }

  DB.loadData().then((database) => {
    const concert = database.concertsById.get(concertId);
    if (!concert) throw new Error(concertId ? `No concert record matches “${concertId}”.` : "This page needs a concert ID in its URL.");

    // Normalize old shared links without changing the underlying record IDs.
    const canonicalParams = new URLSearchParams(params);
    canonicalParams.set("id", DB.programSlug(concert.id));
    const canonicalUrl = `${window.location.pathname}?${canonicalParams}${params.has("id") ? window.location.hash : ""}`;
    history.replaceState(history.state, "", canonicalUrl);

    fillField("title", concert.title || "Untitled concert");
    fillField("date", concert.date || concert.year);
    DB.renderLocation(document.getElementById("program-place"), concert);
    fillField("series", concert.ensemble);
    const hasSeries = Boolean(String(concert.ensemble || "").trim());
    const seriesRow = document.getElementById("program-series")?.closest("div");
    if (seriesRow) seriesRow.hidden = !hasSeries;
    document.querySelector(".event-strip")?.classList.toggle("is-location-only", !hasSeries);
    displayArchiveSources(concert);
    displayImageSource(concert, database);
    displaySourceUrl(concert);
    const programNotes = String(concert.program_notes || "").trim();
    const notesSection = document.getElementById("program-notes-section");
    const notesText = document.getElementById("program-notes");
    if (notesText) notesText.innerHTML = DB.narrativeHtml(programNotes);
    if (notesSection) notesSection.hidden = !programNotes;
    DB.setText("#program-id", concert.id);
    const headingDate = document.getElementById("program-heading-date");
    if (headingDate && DB.isoDate(concert)) headingDate.dateTime = DB.isoDate(concert);
    displayProgramItems(concert, database);
    displayPeople(concert, database);
    displayScan(concert, database);
    setupRecordActions(concert);
    DB.setupPersonPreviews(database);
    detail.setAttribute("aria-busy", "false");
    document.title = `${concert.title || concert.id} · Early Music Concerts`;
  }).catch((error) => DB.showError(detail, error, "This concert program could not be displayed."));
}());
