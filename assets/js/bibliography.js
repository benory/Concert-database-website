(function () {
  "use strict";

  function doiUrl(value) {
    const identifier = String(value || "").trim().replace(/^doi:\s*/i, "")
      .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
    return /^10\.\d{4,9}\/[^\s<>"]+$/i.test(identifier) ? `https://doi.org/${identifier}` : "";
  }

  // Full Chicago notes, not bibliography entries. Preserve supplied names and
  // publishing evidence; concert/item page references override general ranges.
  // https://www.chicagomanualofstyle.org/tools_citationguide/citation-guide-1.html
  function note(edition, specificPages) {
    const clean = (value) => String(value || "").replace(/<\/?i>/gi, "").trim();
    const author = clean(edition.author);
    const editor = clean(edition.editor);
    const title = clean(edition.container_title);
    const article = clean(edition.article_title).replace(/\.$/, "");
    const pages = clean(specificPages || edition.pages).replace(/^pp?\.\s*/i, "").replace(/\.$/, "");
    const editors = /\s(?:and|und|&)\s|;/.test(editor) ? "eds." : "ed.";
    const imprint = [
      [clean(edition.location), clean(edition.publisher)].filter(Boolean).join(": ").replace(/^\((.*)\)$/, "$1"),
      clean(edition.publication_year),
    ].filter(Boolean).join(", ");
    const editionNumber = clean(edition.edition);
    const ordinal = (number) => {
      const lastTwo = number % 100;
      return `${number}${lastTwo >= 11 && lastTwo <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] || "th")}`;
    };
    const editionLabel = /^\d+$/.test(editionNumber) ? `${ordinal(Number(editionNumber))} ed.`
      : /^\d+(?:st|nd|rd|th)$/i.test(editionNumber) ? `${editionNumber} ed.` : editionNumber;
    const volume = clean(edition.volume);
    const volumeLabel = /\bvol(?:s|umes)?\.?$/i.test(volume) ? volume
      : `${/[-–—,;&]|\b(?:and|und)\b/i.test(volume) ? "vols." : "vol."} ${volume.replace(/^vols?\.\s*/i, "")}`;
    const series = [clean(edition.series), clean(edition.series_volume)].filter(Boolean).join(" ");
    const journal = article && title && !editor && !edition.publisher && !edition.location;
    let citation;

    if (article) {
      const quoted = `“${article}${title && !/[?!]$/.test(article) ? "," : ""}”`;
      const heading = [author, quoted].filter(Boolean).join(", ");
      const container = [editor ? `in ${title}` : title, journal ? clean(edition.volume) : ""].filter(Boolean).join(" ");
      citation = `${heading}${container ? ` ${container}` : ""}`;
      if (editor) citation += `, ed. ${editor}`;
      if (!journal && edition.volume) citation += `, ${volumeLabel}`;
      if (series) citation += `, ${series}`;
      const publication = journal ? clean(edition.publication_year) : imprint;
      if (publication) citation += ` (${publication})`;
      if (pages) citation += `${journal ? ": " : ", "}${pages}`;
    } else {
      const credit = author || (editor ? `${editor}, ${editors}` : "");
      const details = [credit, title, author && editor ? `ed. ${editor}` : "", editionLabel,
        volume ? volumeLabel : "", series].filter(Boolean);
      citation = details.join(", ");
      if (imprint) citation += `${citation ? " " : ""}(${imprint})`;
      if (pages) citation += `${citation ? ", " : ""}${pages}`;
    }
    const doi = doiUrl(edition.doi);
    if (doi) return [citation.replace(/\.$/, ""), doi].filter(Boolean).join(". ");
    // An article without publication data still needs a clean final stop.
    citation = citation.replace(/,”$/, ".”");
    citation = citation.replace(/([^.!?])”$/, "$1.”");
    return !citation || /[.!?][”"]?$/.test(citation) ? citation : `${citation}.`;
  }

  // Return only text to italicize; the renderer creates DOM elements safely.
  function titles(edition) {
    if (!edition) return [];
    const title = String(edition.container_title || "").replace(/<\/?i>/gi, "").trim();
    const marked = Object.values(edition).filter((value) => typeof value === "string")
      .flatMap((value) => [...value.matchAll(/<i>([\s\S]*?)<\/i>/gi)].map((match) => match[1]));
    return [...new Set([title, ...marked].filter(Boolean))];
  }

  // Resolve authority references while keeping supplied page ranges with their entry.
  function references(value, editionsById, pages) {
    const statements = String(value || "").split(/\s*;\s*/).map((part) => part.trim()).filter(Boolean);
    const locations = String(pages || "").split(/\s*;\s*/).map((part) => part.trim());
    return statements.map((statement, index) => {
      const match = statement.match(/^((?:BIB|EDN):[\p{L}\p{N}_.-]+)(.*)$/u);
      const edition = match && editionsById.get(match[1]);
      const pairedPages = locations.length === statements.length ? locations[index] : "";
      const inlinePages = match ? match[2].replace(/^[\s,;:—–-]+/, "") : "";
      if (edition) return {
        bibliographic: true,
        text: note(edition, inlinePages || pairedPages),
        titles: titles(edition),
        url: doiUrl(edition.doi) || edition.url || "",
      };
      return {
        text: [statement.replace(/<\/?i>/gi, ""), pairedPages].filter(Boolean).join(", "),
        titles: [...statement.matchAll(/<i>([\s\S]*?)<\/i>/gi)].map((part) => part[1]),
        url: "",
      };
    });
  }

  window.ConcertBibliography = { note, titles, references, doiUrl };
}());
