(function () {
  "use strict";
  const DB = window.ConcertDB;
  if (!DB) return;

  function splitReferences(value, authorityPattern) {
    const text = String(value || "").trim();
    if (!text) return [];
    return authorityPattern.test(text)
      ? text.split(/\s*;\s*/).map((part) => part.trim()).filter(Boolean)
      : [text];
  }

  function joinAuthorityNote(label, note) {
    if (!note) return label;
    return `${label}${/^[,.;:!?\])]/.test(note) ? "" : " "}${note}`;
  }

  function sourceDescription(statement, database) {
    const match = statement.match(/\bSRC:[\p{L}\p{N}_.-]+/u);
    if (!match) return statement;
    const source = database.sourcesById.get(match[0]);
    if (!source) return DB.displayIdentifier(statement) || statement;
    const note = statement.replace(match[0], "").trim();
    const label = DB.sourceLabel(source) || DB.displayIdentifier(match[0]) || match[0];
    return joinAuthorityNote(label, note);
  }

  function editionDescription(statement, database, specificPages) {
    const match = statement.match(/\b(?:EDN|BIB):[\p{L}\p{N}_.-]+/u);
    if (!match) return statement;
    const edition = database.editionsById.get(match[0]);
    const note = statement.replace(match[0], "").trim();
    const label = edition ? window.ConcertBibliography.note(edition, specificPages)
      : (DB.displayIdentifier(match[0]) || match[0]);
    return joinAuthorityNote(label, note);
  }

  function descriptionsWithLocations(references, locations, describe, authorityPattern, separator = " — ", consumesLocation = () => false) {
    const referenceParts = splitReferences(references, authorityPattern);
    const locationParts = referenceParts.length > 1
      ? String(locations || "").split(/\s*;\s*/).map((part) => part.trim()).filter(Boolean)
      : [String(locations || "").trim()].filter(Boolean);
    const descriptions = referenceParts.map((reference, index) => {
      const location = locationParts.length === referenceParts.length ? locationParts[index] : "";
      const consumed = location && consumesLocation(reference);
      return `${describe(reference, consumed ? location : undefined)}${location && !consumed ? `${separator}${location}` : ""}`;
    });
    if (descriptions.length && locations && locationParts.length !== referenceParts.length) {
      descriptions[descriptions.length - 1] += `${separator}${locations}`;
    }
    return descriptions;
  }

  function appendWithCitations(container, text, titles = []) {
    const candidates = [...new Set(titles.filter(Boolean))].sort((a, b) => b.length - a.length);
    function appendText(value) {
      if (container.closest("a")) {
        container.append(document.createTextNode(value));
        return;
      }
      let offset = 0;
      for (const match of value.matchAll(/https:\/\/doi\.org\/[^\s<>]+/g)) {
        const url = match[0].replace(/[.,;]+$/, "");
        if (match.index > offset) container.append(document.createTextNode(value.slice(offset, match.index)));
        const link = document.createElement("a");
        link.href = url;
        link.textContent = url;
        link.target = "_blank";
        link.rel = "noopener";
        container.append(link);
        offset = match.index + url.length;
      }
      if (offset < value.length) container.append(document.createTextNode(value.slice(offset)));
    }
    let remainder = text;
    while (remainder) {
      const matches = candidates
        .map((title) => ({ title, index: remainder.indexOf(title) }))
        .filter(({ index }) => index >= 0)
        .sort((a, b) => a.index - b.index || b.title.length - a.title.length);
      const match = matches[0];
      if (!match) {
        appendText(remainder);
        return;
      }
      if (match.index) appendText(remainder.slice(0, match.index));
      const citation = document.createElement("cite");
      citation.textContent = match.title;
      container.append(citation);
      remainder = remainder.slice(match.index + match.title.length);
    }
  }

  function editionTitles(references, database) {
    return String(references || "")
      .match(/\b(?:EDN|BIB):[\p{L}\p{N}_.-]+/gu)
      ?.flatMap((identifier) => window.ConcertBibliography.titles(database.editionsById.get(identifier)))
      .filter(Boolean) || [];
  }

  function sourceLinks(references, database) {
    return splitReferences(references, /\bSRC:/u).map((statement) => {
      const identifier = statement.match(/\bSRC:[\p{L}\p{N}_.-]+/u)?.[0];
      const source = identifier && database.sourcesById.get(identifier);
      return source ? DB.sourceConcertsUrl(source) : "";
    });
  }

  function appendReference(container, label, descriptions, options = {}) {
    const { scanUrl = "", citeTitles = [], links = [], linkLabels = [], bibliography = false } = options;
    if (!descriptions.length && !scanUrl) return;
    const line = document.createElement("span");
    line.className = `program-item-reference${bibliography ? " has-bibliography" : ""}`;
    const heading = document.createElement("strong");
    heading.textContent = label;
    line.append(heading);
    const citations = bibliography ? document.createElement("span") : line;
    if (bibliography) line.append(citations);
    descriptions.forEach((description, index) => {
      if (!bibliography) line.append(document.createTextNode(index ? "; " : " "));
      if (links[index]) {
        const link = document.createElement("a");
        link.className = "program-item-source-link";
        link.href = links[index];
        const linkedText = linkLabels[index] || description;
        appendWithCitations(link, linkedText, citeTitles);
        line.append(link);
        if (linkLabels[index]) appendWithCitations(line, description.slice(linkedText.length), citeTitles);
      } else if (bibliography) {
        const citation = document.createElement("span");
        citation.className = "bibliography-entry";
        appendWithCitations(citation, description, citeTitles);
        citations.append(citation);
      } else {
        appendWithCitations(line, description, citeTitles);
      }
    });
    if (scanUrl) {
      const scan = document.createElement("a");
      scan.className = "program-item-scan-link";
      scan.href = scanUrl;
      scan.target = "_blank";
      scan.rel = "noopener";
      scan.textContent = descriptions.length ? " View edition scan ↗" : "View edition scan ↗";
      citations.append(scan);
    }
    container.append(line);
    return citations;
  }

  function displayProgramReferences(container, program, database) {
    if (!container) return;
    appendReference(
      container,
      "Source:",
      descriptionsWithLocations(program.source_id, program.folios, (identifier) => sourceDescription(identifier, database), /\bSRC:/u, ", "),
      {
        links: sourceLinks(program.source_id, database),
        linkLabels: splitReferences(program.source_id, /\bSRC:/u).map((reference) => sourceDescription(reference, database)),
      },
    );
    const editionReferences = appendReference(
      container,
      "Edition:",
      descriptionsWithLocations(program.edition, program.edition_pages, (identifier, pages) => editionDescription(identifier, database, pages), /\b(?:EDN|BIB):/u,
        " — ", (reference) => database.editionsById.has(reference.match(/\b(?:EDN|BIB):[\p{L}\p{N}_.-]+/u)?.[0])),
      {
        bibliography: true,
        scanUrl: program.work_edition_scan,
        citeTitles: editionTitles(program.edition, database),
      },
    );
    const scans = [...new Set(program.edition_scan_ids || [])]
      .map((id) => database.editionScansById?.get(id)).filter((scan) => scan && !scan.suppress && scan.scan_url);
    for (const scan of scans) {
      const link = document.createElement("a");
      link.className = "edition-score-link";
      link.href = scan.scan_url;
      link.dataset.editionScan = scan.id;
      link.dataset.editionProgram = program.piece_id;
      link.setAttribute("aria-controls", document.getElementById?.("program-scan") ? "program-scan" : "concert-program-preview");
      link.setAttribute("aria-label", `View score: ${scan.title || program.work_name || "Edition scan"}`);
      link.textContent = scans.length > 1 ? `View score${scan.printed_pages ? `, pp. ${scan.printed_pages}` : ""}` : "View score";
      (editionReferences || container).append(link);
    }
    container.hidden = container.children.length === 0;
  }

  function displayComposerCredits(container, program, database) {
    if (!container) return;
    const credits = program.composer_credits || [];
    if (!credits.length) {
      container.textContent = "Composer unknown";
      return;
    }

    const fragment = document.createDocumentFragment();
    credits.forEach((credit) => {
      if (credit.separatorBefore) fragment.append(document.createTextNode(credit.separatorBefore));
      if (!credit.id) {
        fragment.append(document.createTextNode(credit.name));
        return;
      }
      const authority = database.composersById.get(credit.id);
      const canonicalName = authority?.name || credit.canonicalName || DB.displayIdentifier(credit.id);
      const link = document.createElement("a");
      link.href = DB.composerUrl({ id: credit.id, name: canonicalName });
      link.textContent = authority?.name || credit.name || canonicalName;
      link.dataset.personPreview = "";
      link.dataset.personId = credit.id;
      link.dataset.personName = canonicalName;
      link.dataset.personRole = "Composer";
      fragment.append(link);

      const dating = DB.composerDating(authority);
      if (dating) {
        const dates = document.createElement("span");
        dates.className = "composer-dates";
        DB.appendDating(dates, dating, "(");
        dates.append(")");
        fragment.append(" ", dates);
      }
    });
    container.replaceChildren(fragment);
  }

  function displayPeople(concert, database, container = document.getElementById("program-people")) {
    if (!container) return;
    const groups = [
      ["Introduction", concert.introduction || []],
      ["Direction", concert.direction || []],
      ["Performers", concert.performers || []],
    ].filter(([, people]) => people.length);

    if (!groups.length) {
      container.innerHTML = "<div><dt>People</dt><dd>Not yet recorded</dd></div>";
      return;
    }

    container.innerHTML = groups.map(([heading, people]) => `<div><dt>${DB.escapeHtml(heading)}</dt><dd>${people.map((person) => {
      const role = person.role || (heading === "Direction" ? "Director" : heading.replace(/s$/, ""));
      const resolved = database.peopleByReference.get(person.id) || database.peopleByReference.get(DB.normalize(person.name)) || person;
      return `${DB.personLink(resolved, role)}${person.role ? ` <span class="person-role">${DB.escapeHtml(person.role)}</span>` : ""}`;
    }).join('<span class="people-separator" aria-hidden="true">; </span>')}</dd></div>`).join("");
  }

  window.ConcertProgramDetails = { appendWithCitations, displayProgramReferences, displayComposerCredits, displayPeople };
}());
