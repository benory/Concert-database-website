(function () {
  "use strict";

  const DB = window.ConcertDB;
  const list = document.getElementById("archive-acknowledgments");
  const status = document.getElementById("archive-acknowledgments-status");
  if (!DB || !list || !status) return;

  const digitalCollections = [
    { prefix: "BIB:Indiana_", name: "Indiana University", country: "United States" },
    { prefix: "BIB:PL_Polona", name: "Polona", country: "Poland" },
    { prefix: "BIB:UMich_", name: "University of Michigan", country: "United States" },
  ];

  function renderCountries(container, institutions) {
    const countries = new Map();
    institutions.forEach((archive) => {
      const country = archive.country || "";
      if (!countries.has(country)) countries.set(country, []);
      countries.get(country).push(archive);
    });

    const fragment = document.createDocumentFragment();
    const columns = [document.createElement("div"), document.createElement("div")];
    const columnWeights = [0, 0];
    columns.forEach((column) => { column.className = "archive-country-column"; });
    [...countries.keys()].sort((first, second) => {
      if (!first) return 1;
      if (!second) return -1;
      return first.localeCompare(second, "en");
    }).forEach((country, index) => {
      const section = document.createElement("section");
      section.className = "archive-country-group";
      const heading = document.createElement("h4");
      heading.id = `${container.id}-${index}`;
      heading.textContent = country || "Other collections";
      section.setAttribute("aria-labelledby", heading.id);
      const entries = document.createElement("ul");
      entries.className = "archive-credit-list";
      countries.get(country).sort((first, second) => (
        String(first.name || "").localeCompare(String(second.name || ""), "en")
      )).forEach((archive) => {
        const item = document.createElement("li");
        const name = archive.name || DB.displayIdentifier(archive.id);
        if (archive.url) {
          const link = document.createElement("a");
          link.href = archive.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = name;
          item.append(link);
        } else {
          item.textContent = name;
        }
        entries.append(item);
      });
      section.append(heading, entries);
      const columnIndex = columnWeights[0] <= columnWeights[1] ? 0 : 1;
      columns[columnIndex].append(section);
      columnWeights[columnIndex] += countries.get(country).length + 2;
    });

    fragment.append(...columns.filter((column) => column.children.length));
    container.replaceChildren(fragment);
    container.parentElement.hidden = !institutions.length;
  }

  async function fetchJson(relativePath) {
    const response = await fetch(DB.path(relativePath), { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Could not load ${relativePath} (${response.status})`);
    const value = await response.json();
    if (!Array.isArray(value)) throw new Error(`${relativePath} is not a JSON array`);
    return value;
  }

  Promise.all([
    fetchJson("/assets/data/concerts.json"),
    fetchJson("/assets/data/archives.json"),
    fetchJson("/assets/data/editions.json"),
  ]).then(([concerts, archives, editions]) => {
    const imageSources = new Set(concerts
      .filter((concert) => String(concert.image_permissions || "").trim().toLowerCase() === "yes")
      .flatMap((concert) => (
        String(concert.image_source || "").match(/\b(?:ARC|BIB):[\p{L}\p{N}_.-]+/gu) || []
      )));
    const contributing = archives.filter((archive) => (
      archive.id !== "ARC:ORY" && imageSources.has(archive.id)
    ));
    const publicCollections = [];
    digitalCollections.forEach((collection) => {
      const edition = editions.find((record) => (
        imageSources.has(record.id) && record.id.startsWith(collection.prefix)
      ));
      if (edition) publicCollections.push({ ...collection, url: edition.url });
    });

    renderCountries(document.getElementById("contributing-archive-countries"), contributing);
    renderCountries(document.getElementById("public-collection-countries"), publicCollections);

    const hasAcknowledgments = contributing.length + publicCollections.length > 0;
    list.hidden = !hasAcknowledgments;
    status.hidden = hasAcknowledgments;
    status.textContent = "Individual program records provide image credits and source citations.";
  }).catch((error) => {
    status.textContent = "The acknowledgments could not be loaded. Image credits and source citations are available on individual program records.";
    console.warn("Archive acknowledgments could not be loaded.", error);
  });
}());
