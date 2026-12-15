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
    let remainder = text;
    while (remainder) {
      const matches = candidates
        .map((title) => ({ title, index: remainder.indexOf(title) }))
        .filter(({ index }) => index >= 0)
        .sort((a, b) => a.index - b.index || b.title.length - a.title.length);
      const match = matches[0];
      if (!match) {
        container.append(document.createTextNode(remainder));
        return;
      }
      if (match.index) container.append(document.createTextNode(remainder.slice(0, match.index)));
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
    const { scanUrl = "", citeTitles = [], links = [], linkLabels = [] } = options;
    if (!descriptions.length && !scanUrl) return;
    const line = document.createElement("span");
    line.className = "program-item-reference";
    const heading = document.createElement("strong");
    heading.textContent = label;
    line.append(heading);
    descriptions.forEach((description, index) => {
      line.append(document.createTextNode(index ? "; " : " "));
      if (links[index]) {
        const link = document.createElement("a");
        link.className = "program-item-source-link";
        link.href = links[index];
        const linkedText = linkLabels[index] || description;
        appendWithCitations(link, linkedText, citeTitles);
        line.append(link);
        if (linkLabels[index]) appendWithCitations(line, description.slice(linkedText.length), citeTitles);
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
      line.append(scan);
    }
    container.append(line);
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
    appendReference(
      container,
      "Edition:",
      descriptionsWithLocations(program.edition, program.edition_pages, (identifier, pages) => editionDescription(identifier, database, pages), /\b(?:EDN|BIB):/u,
        " — ", (reference) => database.editionsById.has(reference.match(/\b(?:EDN|BIB):[\p{L}\p{N}_.-]+/u)?.[0])),
      {
        scanUrl: program.work_edition_scan,
        citeTitles: editionTitles(program.edition, database),
      },
    );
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
