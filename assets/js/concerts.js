(function () {
  "use strict";

  const DB = window.ConcertDB;
  const MapUI = window.ConcertMapUI;
  const Autocomplete = window.ConcertSearchAutocomplete;
  const Results = window.ConcertResults;
  const search = document.getElementById("program-search");
  const searchForm = document.getElementById("program-search-form");
  const count = document.getElementById("program-count");
  const list = document.getElementById("program-list");
  const results = document.getElementById("program-results");
  const empty = document.getElementById("program-empty");
  const startInput = document.getElementById("date-start");
  const endInput = document.getElementById("date-end");
  const rangeOutput = document.getElementById("date-range-output");
  const rangeTrack = document.querySelector(".dual-range");
  const histogram = document.getElementById("date-histogram");
  const timelinePanel = document.getElementById("concert-date-filter");
  const cardTemplate = document.getElementById("program-card-template");
  const heading = document.getElementById("concerts-heading");
  const eyebrow = document.getElementById("concerts-eyebrow");
  const browser = document.querySelector(".concert-browser");
  const mapView = document.getElementById("concert-map-view");
  const authorityContext = document.getElementById("authority-context");
  const authorityContextIdentity = document.getElementById("authority-context-identity");
  const composerPerformanceCounts = document.getElementById("composer-performance-counts");
  const authorityContextLinks = document.getElementById("authority-context-links");
  const authorityContextDetails = document.getElementById("authority-context-details");
  const sourceCatalogLinks = document.getElementById("source-catalog-links");
  const clearSearch = document.getElementById("concert-clear-search");
  const programPreview = document.getElementById("concert-program-preview");
  const programPreviewTitle = document.getElementById("concert-program-preview-title");
  const programPreviewMeta = document.getElementById("concert-program-preview-meta");
  const programPreviewImage = document.getElementById("concert-program-preview-image");
  const programPreviewOrder = document.getElementById("concert-program-preview-order");
  const programPreviewLink = document.getElementById("concert-program-preview-link");
  const timeline = { startInput, endInput, output: rangeOutput, track: rangeTrack, histogram };

  if (!DB || !MapUI || !Results || !search || !list || !startInput || !endInput) return;

  let database;
  let maps;
  let matchingConcerts = [];
  let selectedId = "";
  let previewedId = "";
  let previewMapView = null;
  let previewMapRestoreFrame;
  let personId = "";
  let composerId = "";
  let composerName = "";
  let sourceId = "";
  let cityFilter = "";
  let countryFilter = "";
  let sourceTextFilter = "";
  let pieceFilter = "";
  let placeFilter = "";

  function queryState() {
    const params = new URLSearchParams(window.location.search);
    const from = Number(params.get("from"));
    const to = Number(params.get("to"));
    return {
      query: params.get("q") || "",
      from: Number.isFinite(from) && from ? MapUI.clamp(from, MapUI.TIMELINE_MIN, MapUI.TIMELINE_MAX) : MapUI.TIMELINE_MIN,
      to: Number.isFinite(to) && to ? MapUI.clamp(to, MapUI.TIMELINE_MIN, MapUI.TIMELINE_MAX) : MapUI.TIMELINE_MAX,
      selected: DB.programId(params.get("program")),
      person: params.get("person") || "",
      composer: DB.composerId(params.get("composer")),
      composerName: params.get("composer_name") || "",
      source: params.get("source") || "",
      city: params.get("city") || "",
      country: params.get("country") || "",
      sourceText: params.get("source_text") || "",
      piece: params.get("piece") || "",
      place: params.get("place") || "",
    };
  }

  function currentFilters() {
    return {
      query: search.value.trim(),
      from: Number(startInput.value),
      to: Number(endInput.value),
      selected: selectedId,
      person: personId,
      composer: composerId,
      composerName,
      source: sourceId,
      city: cityFilter,
      country: countryFilter,
      sourceText: sourceTextFilter,
      piece: pieceFilter,
      place: placeFilter,
    };
  }

  function persist(filters, replace) {
    const params = new URLSearchParams();
    if (filters.query) params.set("q", filters.query);
    if (filters.from > MapUI.TIMELINE_MIN) params.set("from", filters.from);
    if (filters.to < MapUI.TIMELINE_MAX) params.set("to", filters.to);
    if (filters.selected) params.set("program", DB.programSlug(filters.selected));
    if (filters.person) params.set("person", filters.person);
    if (filters.composer) params.set("composer", DB.composerSlug(filters.composer));
    if (filters.composerName) params.set("composer_name", filters.composerName);
    if (filters.source) params.set("source", filters.source);
    if (filters.city) params.set("city", filters.city);
    if (filters.country) params.set("country", filters.country);
    if (filters.sourceText) params.set("source_text", filters.sourceText);
    if (filters.piece) params.set("piece", filters.piece);
    if (filters.place) params.set("place", filters.place);
    const method = replace ? "replaceState" : "pushState";
    history[method](null, "", `${window.location.pathname}${params.toString() ? `?${params}` : ""}`);
  }

  function chronologyConcerts(filters) {
    return Results.chronologyConcerts(database, filters);
  }

  function setCardLine(node, value) {
    if (!node) return;
    node.textContent = value;
    node.title = value;
    node.hidden = !value;
  }

  function renderAuthorityLinks(container, person) {
    if (!container) return;
    const identifiers = DB.personAuthorityIdentifiers(person);
    const fragment = document.createDocumentFragment();
    identifiers.forEach((identifier) => {
      const node = document.createElement(identifier.url ? "a" : "span");
      node.textContent = [identifier.label, identifier.value].filter(Boolean).join(" ");
      if (identifier.url) {
        node.href = identifier.url;
        node.target = "_blank";
        node.rel = "noopener";
        node.append(document.createTextNode(" ↗"));
      }
      fragment.append(node);
    });
    container.replaceChildren(fragment);
    container.hidden = identifiers.length === 0;
  }

  function renderSourceLinks(source) {
    if (!sourceCatalogLinks) return;
    const links = sourceCatalogLinks.querySelectorAll("[data-source-url]");
    links.forEach((link) => {
      const url = String(source?.[link.dataset.sourceUrl] || "").trim();
      link.hidden = !url;
      if (url) link.href = url;
      else link.removeAttribute("href");
    });
    sourceCatalogLinks.hidden = !sourceCatalogLinks.querySelector("a[href]");
  }

  function renderCardHits(container, concert, filters) {
    if (!container) return;
    const hits = Results.hits(concert, filters, database);
    container.hidden = !hits.programs.length && !hits.people.length;
    if (container.hidden) return;
    const fragment = document.createDocumentFragment();
    if (hits.programs.length) {
      const label = document.createElement("span");
      label.className = "program-hits-label";
      label.textContent = filters.composer || filters.composerName ? "Pieces" : "Matching pieces";
      const pieces = document.createElement("ul");
      hits.programs.forEach((program) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        const title = document.createElement("em");
        title.textContent = program.work_name || program.standardized_work_name || "Untitled work";
        link.append(title);
        link.href = DB.pieceUrl(program);
        const composer = program.canonical_composer || program.composer_name || "Composer unknown";
        item.append(document.createTextNode(`${composer}, `), link);
        pieces.append(item);
      });
      fragment.append(label, pieces);
    }
    if (hits.people.length) {
      const people = document.createElement("ul");
      people.className = "program-person-hits";
      hits.people.forEach((person) => {
        const item = document.createElement("li");
        item.textContent = `${person.name || DB.displayIdentifier(person.id)} — ${person.role}`;
        people.append(item);
      });
      fragment.append(people);
    }
    container.replaceChildren(fragment);
  }

  function cardFor(concert, filters) {
    const ensemble = String(concert.ensemble || "").trim();
    const direction = (concert.direction || []).filter((person) => person.id !== filters.person).map((person) => person.name).filter(Boolean);
    const directionLabel = direction.length ? `Directed by ${direction.join(", ")}` : "";
    const fragment = cardTemplate.content.cloneNode(true);
    const card = fragment.querySelector("[data-program-card]");
    card.dataset.concertId = concert.id;
    if (concert.id === filters.selected) {
      card.classList.add("is-selected");
    }
    const time = fragment.querySelector("[data-program-date]");
    time.textContent = DB.compactDate(concert);
    if (DB.isoDate(concert)) time.dateTime = DB.isoDate(concert);
    const title = fragment.querySelector("[data-program-title]");
    title.textContent = concert.title || "Untitled concert";
    title.href = DB.programUrl(concert.id);
    const previewButton = fragment.querySelector("[data-program-select]");
    previewButton.setAttribute("aria-label", `Preview program for ${concert.title || "untitled concert"}`);
    previewButton.setAttribute("aria-expanded", String(concert.id === previewedId));
    DB.renderLocation(fragment.querySelector("[data-program-meta]"), concert, { onMapSelect: focusConcertLocation });
    setCardLine(fragment.querySelector("[data-program-ensemble]"), ensemble);
    setCardLine(fragment.querySelector("[data-program-direction]"), directionLabel);
    renderCardHits(fragment.querySelector("[data-program-hits]"), concert, filters);
    return fragment;
  }

  function permittedScan(concert) {
    if (String(concert.image_permissions || "").toLowerCase() !== "yes") return "";
    return String(concert.scan_url || concert.image_url || concert.externally_hosted_image || "").trim();
  }

  function resetProgramPreviewMedia() {
    if (programPreviewImage) {
      programPreviewImage.hidden = true;
      programPreviewImage.removeAttribute("src");
      programPreviewImage.alt = "";
      programPreviewImage.onerror = null;
    }
    if (programPreviewOrder) {
      programPreviewOrder.hidden = true;
      programPreviewOrder.replaceChildren();
    }
  }

  function renderPreviewProgramOrder(concert) {
    if (!programPreviewOrder) return;
    const heading = document.createElement("h3");
    heading.textContent = "Program order";
    programPreviewOrder.append(heading);

    if (!concert.programs.length) {
      const emptyProgram = document.createElement("p");
      emptyProgram.textContent = "The program order has not yet been entered.";
      programPreviewOrder.append(emptyProgram);
      programPreviewOrder.hidden = false;
      return;
    }

    const items = document.createElement("ol");
    concert.programs.forEach((program) => {
      const item = document.createElement("li");
      const work = document.createElement("strong");
      const composer = document.createElement("span");
      work.textContent = program.work_name || program.standardized_work_name || "Untitled work";
      composer.textContent = program.composer_name || program.canonical_composer || DB.displayIdentifier(program.composer_id) || "Composer unknown";
      if (Number(program.order)) item.value = Number(program.order);
      item.append(work, composer);
      items.append(item);
    });
    programPreviewOrder.append(items);
    programPreviewOrder.hidden = false;
  }

  function showProgramPreview(concert) {
    if (!programPreview || !mapView) return;
    window.cancelAnimationFrame(previewMapRestoreFrame);
    if (programPreview.hidden) previewMapView = maps?.captureView() || null;
    previewedId = concert.id;
    selectedId = concert.id;
    const filters = currentFilters();
    persist(filters, true);
    renderList(matchingConcerts, filters);

    const title = concert.title || "Untitled concert";
    const location = DB.locationLabel(concert);
    if (programPreviewTitle) programPreviewTitle.textContent = title;
    if (programPreviewMeta) programPreviewMeta.textContent = [DB.compactDate(concert), location].filter(Boolean).join(" · ");
    if (programPreviewLink) {
      programPreviewLink.href = DB.programUrl(concert.id);
      programPreviewLink.setAttribute("aria-label", `View concert page for ${title}`);
    }
    resetProgramPreviewMedia();

    const scan = permittedScan(concert);
    const preview = database.programPreviewsById.get(concert.id);
    const firstPage = scan && (preview?.preview_url ? DB.path(preview.preview_url) : /\.pdf(?:$|[?#])/i.test(scan) ? "" : scan);
    if (firstPage && programPreviewImage) {
      programPreviewImage.src = firstPage;
      programPreviewImage.alt = `First page of the program for ${title}`;
      programPreviewImage.hidden = false;
      programPreviewImage.onerror = () => {
        programPreviewImage.hidden = true;
        renderPreviewProgramOrder(concert);
      };
    } else {
      renderPreviewProgramOrder(concert);
    }

    mapView.hidden = true;
    programPreview.hidden = false;
    document.body.classList.add("has-program-preview");
    window.requestAnimationFrame(() => {
      const isCompact = window.matchMedia("(max-width: 1000px)").matches;
      programPreview.focus({ preventScroll: !isCompact });
      if (isCompact) programPreview.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function hideProgramPreview(options) {
    const settings = options || {};
    if (!programPreview || programPreview.hidden) return;
    const restoreId = previewedId;
    const restoreMapView = settings.restoreMapView !== false ? previewMapView : null;
    previewMapView = null;
    previewedId = "";
    resetProgramPreviewMedia();
    programPreview.hidden = true;
    document.body.classList.remove("has-program-preview");
    if (mapView) mapView.hidden = false;
    if (settings.rerender !== false) renderList(matchingConcerts, currentFilters());
    window.cancelAnimationFrame(previewMapRestoreFrame);
    if (maps) {
      previewMapRestoreFrame = window.requestAnimationFrame(() => {
        if (mapView?.hidden) return;
        if (restoreMapView) maps.restoreView(restoreMapView);
        else maps.invalidate();
      });
    }
    if (settings.restoreFocus !== false && restoreId) {
      window.requestAnimationFrame(() => {
        document.querySelector(`[data-concert-id="${CSS.escape(restoreId)}"] [data-program-select]`)?.focus({ preventScroll: true });
      });
    }
  }

  function focusConcertLocation(concert) {
    if (!maps) return;
    hideProgramPreview({ restoreFocus: false, restoreMapView: false });
    window.cancelAnimationFrame(previewMapRestoreFrame);
    maps.focusConcert(concert);
    if (window.matchMedia("(max-width: 1000px)").matches) {
      mapView?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderList(concerts, filters) {
    const fragment = document.createDocumentFragment();
    concerts.forEach((concert) => fragment.append(cardFor(concert, filters)));
    list.replaceChildren(fragment);
    results?.setAttribute("aria-busy", "false");
    if (empty) empty.hidden = concerts.length !== 0;
    const composerSelected = !filters.piece && Boolean(filters.composer || filters.composerName);
    if (count) {
      count.hidden = composerSelected;
      count.textContent = `${concerts.length.toLocaleString()} ${concerts.length === 1 ? "concert" : "concerts"}`;
    }
    if (composerPerformanceCounts) {
      composerPerformanceCounts.hidden = !composerSelected;
      if (composerSelected) {
        const totals = Results.composerCounts(concerts, filters, database);
        composerPerformanceCounts.querySelector("[data-composer-concert-count]").textContent = totals.concerts.toLocaleString();
        composerPerformanceCounts.querySelector("[data-composer-concert-label]").textContent = totals.concerts === 1 ? "concert" : "concerts";
        composerPerformanceCounts.querySelector("[data-composer-piece-count]").textContent = totals.pieces.toLocaleString();
        composerPerformanceCounts.querySelector("[data-composer-piece-label]").textContent = totals.pieces === 1 ? "piece performed" : "pieces performed";
      }
    }
  }

  function renderMaps(filters) {
    window.cancelAnimationFrame(previewMapRestoreFrame);
    maps.render(matchingConcerts, {
      availabilityConcerts: chronologyConcerts(filters),
      selectedId: filters.selected,
      useContext: !filters.query
        && !filters.person
        && !filters.composer
        && !filters.composerName
        && !filters.source
        && !filters.city
        && !filters.country
        && !filters.sourceText
        && !filters.piece
        && !filters.place
        && filters.from === MapUI.TIMELINE_MIN
        && filters.to === MapUI.TIMELINE_MAX,
    });
    window.requestAnimationFrame(() => maps.invalidate());
  }

  function renderSelectionLabel(container, filters, label) {
    if (!container) return;
    const piece = Results.pieceSelection(filters, database);
    if (!piece) {
      container.textContent = label;
      return;
    }
    const title = document.createElement("em");
    title.textContent = piece.title;
    container.replaceChildren(document.createTextNode(`${piece.composer}, `), title);
  }

  function updateAuthorityContext(filters) {
    const composerSelected = !filters.piece && Boolean(filters.composer || filters.composerName);
    const composer = composerSelected ? database.composersById.get(filters.composer) : null;
    const person = !filters.piece && !composerSelected && database.peopleByReference.get(filters.person);
    const source = !filters.piece && !composerSelected && !person && database.sourcesById.get(filters.source);
    const hasAuthorityLayout = composerSelected || Boolean(person);
    if (timelinePanel) timelinePanel.hidden = !hasAuthorityLayout && !source;
    browser?.classList.toggle("is-authority-view", hasAuthorityLayout);
    renderSourceLinks(source);
    renderAuthorityLinks(authorityContextLinks, composer || person);

    let section = "Concert programs";
    let name = "All concerts";
    let identity = "";
    let details = "";
    const dating = composer ? DB.composerDating(composer) : null;
    if (filters.piece) {
      section = "Piece";
      name = Results.selectionLabel(filters, database);
    } else if (composerSelected) {
      section = "Composer";
      name = Results.selectionLabel(filters, database);
      if (composer?.places_active) details = `Places active: ${composer.places_active}`;
    } else if (person) {
      section = "Person";
      name = person.name;
      const lifeDates = person.birth_year && person.death_year
        ? `${person.birth_year}–${person.death_year}`
        : (person.birth_year ? `b. ${person.birth_year}` : (person.death_year ? `d. ${person.death_year}` : ""));
      identity = [lifeDates, person.position].filter(Boolean).join(" · ");
      details = person.narrative_description || "Biographical description not yet available.";
    } else if (source) {
      section = "Musical source";
      name = DB.sourceLabel(source);
    }

    if (authorityContextIdentity) {
      authorityContextIdentity.textContent = identity;
      authorityContextIdentity.hidden = !identity;
    }
    if (authorityContextDetails) {
      authorityContextDetails.textContent = details;
      authorityContextDetails.hidden = !details;
    }
    if (authorityContext) {
      const hasLinks = authorityContextLinks && !authorityContextLinks.hidden;
      authorityContext.hidden = !composerSelected && !identity && !dating && !details && !hasLinks;
    }
    if (eyebrow) eyebrow.textContent = section;
    renderSelectionLabel(heading, filters, name);
    if (heading && dating) {
      const dates = document.createElement("span");
      dates.className = "composer-dates";
      dates.append("(");
      DB.appendDating(dates, dating, "");
      dates.append(")");
      heading.append(" ", dates);
    }
    document.title = `${name} · Early Music Concerts`;
  }

  function update(options) {
    const settings = options || {};
    if (settings.clearSelected) {
      selectedId = "";
      hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
    }
    const filters = currentFilters();
    updateAuthorityContext(filters);
    if (clearSearch) {
      const label = Results.selectionLabel(filters, database);
      const hasDates = filters.from !== MapUI.TIMELINE_MIN || filters.to !== MapUI.TIMELINE_MAX;
      clearSearch.hidden = !label && !hasDates;
      renderSelectionLabel(clearSearch.querySelector("[data-active-search-label]"), filters, label || `${filters.from}–${filters.to}`);
      clearSearch.title = "Clear search and show all concerts";
    }
    const chronology = chronologyConcerts(filters);
    MapUI.setTimelineConcerts(timeline, chronology);
    matchingConcerts = chronology.filter((concert) => MapUI.dateMatches(concert, filters.from, filters.to));
    persist(filters, settings.replace !== false);
    renderList(matchingConcerts, filters);
    if (settings.resetScroll) {
      const scroller = document.querySelector(".concert-browser-primary");
      if (scroller) scroller.scrollTop = 0;
    }
    renderMaps(filters);
  }

  function selectConcert(concert) {
    selectedId = concert.id;
    const filters = currentFilters();
    persist(filters, false);
    renderList(matchingConcerts, filters);
    document.querySelector(`[data-concert-id="${CSS.escape(concert.id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function applyUrlState() {
    hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
    const stored = queryState();
    search.value = Results.searchQuery(stored, database);
    startInput.value = stored.from;
    endInput.value = Math.max(stored.from, stored.to);
    selectedId = stored.selected;
    personId = stored.person;
    composerId = stored.composer;
    composerName = stored.composerName;
    sourceId = stored.source;
    cityFilter = stored.city;
    countryFilter = stored.country;
    sourceTextFilter = stored.sourceText;
    pieceFilter = stored.piece;
    placeFilter = stored.place;
    update({ replace: true });
  }

  DB.loadData().then((loaded) => {
    database = loaded;
    maps = MapUI.createToggleMap({
      nodeId: "concert-map",
      toggleId: "concert-map-toggle",
      statusId: "concert-map-status",
      onSelect: selectConcert,
      zoomControl: true,
      zoomPosition: "bottomright",
    });
    MapUI.initializeTimeline(timeline, database.concerts);
    applyUrlState();

    const autocomplete = Autocomplete?.setup(search, database, {
      onChoose(suggestion) {
        search.value = "";
        personId = suggestion.kind === "person" ? suggestion.id : "";
        composerId = suggestion.kind === "composer" ? suggestion.id : "";
        composerName = suggestion.kind === "composer" && !suggestion.id ? suggestion.name : "";
        sourceId = suggestion.kind === "source" ? suggestion.id : "";
        cityFilter = suggestion.kind === "city" ? suggestion.name : "";
        countryFilter = suggestion.kind === "country" ? suggestion.name : "";
        sourceTextFilter = suggestion.kind === "source-text" ? suggestion.name : "";
        pieceFilter = "";
        placeFilter = "";
        update({ replace: true, resetScroll: true, clearSelected: true });
        results?.focus({ preventScroll: true });
        return true;
      },
    });
    search.addEventListener("input", () => {
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    searchForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      autocomplete?.close();
      results?.focus({ preventScroll: true });
    });
    startInput.addEventListener("input", () => {
      if (Number(startInput.value) > Number(endInput.value)) endInput.value = startInput.value;
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    endInput.addEventListener("input", () => {
      if (Number(endInput.value) < Number(startInput.value)) startInput.value = endInput.value;
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    function clearFilters() {
      autocomplete?.close();
      search.value = "";
      startInput.value = MapUI.TIMELINE_MIN;
      endInput.value = MapUI.TIMELINE_MAX;
      selectedId = "";
      personId = "";
      composerId = "";
      composerName = "";
      sourceId = "";
      cityFilter = "";
      countryFilter = "";
      sourceTextFilter = "";
      pieceFilter = "";
      placeFilter = "";
      hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
      update({ replace: false, resetScroll: true });
      search.focus();
    }
    clearSearch?.addEventListener("click", clearFilters);
    document.querySelector("[data-clear-program-filters]")?.addEventListener("click", clearFilters);
    list.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-program-select]");
      if (!trigger) return;
      const card = trigger.closest("[data-concert-id]");
      const concert = database.concertsById.get(card?.dataset.concertId || "");
      if (concert) showProgramPreview(concert);
    });
    document.querySelector("[data-close-program-preview]")?.addEventListener("click", () => hideProgramPreview());
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && programPreview && !programPreview.hidden) {
        event.preventDefault();
        hideProgramPreview();
      }
    });
    window.addEventListener("popstate", applyUrlState);
  }).catch((error) => DB.showError(results || list, error, "Concert programs could not be loaded."));
}());
