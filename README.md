# Early Music Concerts

*Performances of Medieval and Renaissance Music, 1915–1960*

[Early Music Concerts](https://concertsdatabase.org/) is a research project by [Benjamin Ory](https://benjaminory.com) documenting early-music performance in Europe and the United States. This repository contains the website, its published dataset, and the scripts that prepare the data for the interface.

## Architecture

The website is a static [Jekyll](https://jekyllrb.com/) site hosted on GitHub Pages. HTML templates and CSS provide the page structure and presentation; JavaScript loads the published JSON data and handles search, filtering, maps, charts, and image viewers in the browser.

The main components are:

- **Data preparation:** Google Sheets holds the linked research tables. A Makefile downloads the spreadsheet feeds, and Ruby converts the records into the JSON structures used by the website. Python packages the downloadable dataset.
- **Search and analysis:** JavaScript builds indexes linking concerts to performed items and authority records. Searches and statistical summaries run in the browser.
- **Mapping:** [Leaflet](https://leafletjs.com/) displays concert locations, Leaflet.markercluster groups nearby records, and [OpenStreetMap](https://www.openstreetmap.org/copyright) supplies the map tiles.
- **Images:** Cloudflare R2 serves program and edition PDFs. Generated WebP images support page-by-page viewing and smaller previews.
- **Submissions:** Cloudflare Workers validate correction and contribution submissions with Cloudflare Turnstile. Google Forms and Apps Script record corrections and deliver email notifications.

## Data model

The published research data comprises eight linked JSON tables:

| Table | Contents |
| --- | --- |
| [concerts.json](assets/data/concerts.json) | Concert titles, dates, locations, ensembles, participants, archival references, and image credits. |
| [programs.json](assets/data/programs.json) | Performed items in program order, with composer, musical source, edition, and score-scan references. |
| [composers.json](assets/data/composers.json) | Standardized composer names, aliases, birth and death dates or years of activity, places of activity, and authority links. |
| [people.json](assets/data/people.json) | Performers, directors, and other participants, with biographical information, references, and authority links. |
| [sources.json](assets/data/sources.json) | Historical manuscripts and prints, with standardized names, aliases, and DIAMM or RISM links where available. |
| [editions.json](assets/data/editions.json) | Bibliographic records from the Early Editions and Bibliography tables. |
| [edition-scans.json](assets/data/edition-scans.json) | Digitized score selections, their edition references, printed page ranges, and availability. |
| [archives.json](assets/data/archives.json) | Archive and collection names, short credit names, locations, and reference links. |

Identifiers connect records across tables. Each performed item belongs to a concert and can refer to multiple composers, sources, or editions. Composer names transcribed from a program are retained separately from the standardized composer records.

Work searches and rankings group items provisionally by composer and transcribed title. These groups are not assertions that every occurrence represents the same composition.

The tables are available individually and as a [single ZIP download](https://concertsdatabase.org/assets/downloads/early-music-concerts-data.zip). The [documentation](https://concertsdatabase.org/documentation/) explains selection criteria, editorial methods, and the meaning of the data.

## Search, maps, and analysis

The [Concerts page](https://concertsdatabase.org/concerts/) combines autocomplete search, active selections, concert listings, maps, and program previews. Composer, person, source, edition, and place selections use this shared results interface. Matching works and participant information appear within concert entries; an individual concert page presents the full record beside the surviving program.

Map markers and clusters link geographic locations to concert records. Regional controls switch between Europe and America, while chronology controls limit the displayed records.

The [Analysis page](https://concertsdatabase.org/analysis/) computes yearly activity and rankings from the published data. Date, country, and place filters update the summaries. Rankings cover composers, provisionally grouped works, sources, editions, performers, and places. Charts use SVG and HTML.

## Programs and edition scans

Program PDFs cleared for reproduction are stored in Cloudflare R2. Python tools use Poppler and WebP encoding to produce page images; smaller first-page thumbnails serve concert listings and map pop-ups. Separate preview manifests record image URLs, dimensions, page counts, and source checksums.

Program pages provide scrolling, zoom, rotation, full-screen viewing, and access to the complete PDF. Where a performed item is linked to an available edition scan, **View score** replaces the program in the same viewer, with an option to return to the program.

Image permissions and scan-suppression settings govern which PDFs and derivatives are published. Bibliographic descriptions remain available independently of scan availability. Credits, archival citations, and links to externally hosted images appear with the relevant concert record.

## Repository structure

- `_layouts/` and `_includes/` — Jekyll templates and shared page elements.
- `assets/css/` — site styles.
- `assets/js/` — data indexing, search, maps, analysis, record displays, and image viewers.
- `assets/data/` — published research tables and image-preview manifests.
- `assets/downloads/` — packaged data downloads.
- `scripts/` — data normalization, packaging, and validation.
- `Makefile` — coordinates data preparation, asset processing, validation, and static-site generation.

## Corrections and contributions

Use **Submit a correction** on a concert page to report an issue with that record. **Contribute** in the navigation opens a form for submitting a program, its date and provenance, an image or URL, and contact details.

## Support and licensing

The project is supported by a Fonds Wetenschappelijk Onderzoek (FWO) Junior Postdoctoral Fellowship held by Benjamin Ory at KU Leuven. Earlier research received support from the American Musicological Society's Ora Frishberg Saloman Fund. Further information and acknowledgments appear on the [About page](https://concertsdatabase.org/about/).

See [LICENSE](LICENSE) for the repository's Creative Commons Attribution–NonCommercial 4.0 International license. Image credits and archival citations are provided with individual concert records; consult those credits for the status of third-party material.
