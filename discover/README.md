# GISMap Online Discovery

`/discover/` is a deliberately separate, static entry point for GISMap Online.
It must remain usable without loading the map workspace, an engine adapter, a
database runtime, or a charting package.

## Content

- `content/collections.json` is the stable route inventory.
- `content/featured.json` is the editorial inventory for the first curated
  examples and learning links.
- Route pages are static HTML so each page has useful text, links, and metadata
  before JavaScript runs (and without requiring JavaScript at all).

Keep links to the workspace absolute (`/?example=…`) and keep links between
Discovery categories under `/discover/`. The workspace owns mapping state;
Discovery must never modify it.

## News

The list on `news/index.html`, the three newest items on `index.html` and the RSS
files (`news/feed.xml`, and one beside each translated News page) come from
`STORIES` and `UPDATES` in `js/side-panel-news.js`, the lists behind "What's new"
in the app. Their translations come from `locales/<lang>/news.json`. To add news,
edit those, then run the commands below; don't edit between `<!-- news -->` and
`<!-- /news -->`. See `scripts/news-feed.mjs`. A story whose button has new
words also needs them, with " →", in each `scripts/discover-locales/<lang>.json`; the
test names what is missing.

## Languages

The language switch in the header links each page to its versions in Spanish,
Brazilian Portuguese and French. Those are generated: `scripts/discover-pages.mjs`
takes the English page here as the template and fills in the text from
`scripts/discover-locales/<lang>.json`, which maps the exact English to its
translation. Don't edit the pages under `/es/descubrir/`, `/pt-br/descobrir/` or
`/fr/decouvrir/`.

`?lang=es` (or `pt-BR`, `fr`, `en`) on any version of a page opens it in that
language, through a few lines of script beside the switch. The workspace tags its
links here with `data-i18n-page` (`js/i18n/index.js`), which adds `?lang=` for the
interface language. Without JavaScript the page opens as addressed.

After changing an English page, run:

    node scripts/apply-site-chrome.mjs
    node scripts/build-examples.mjs
    node --test tests/discover-languages.test.mjs

The test, which CI runs, fails and names each piece of text that needs a new
translation, until all three languages have one. Meanwhile the translated pages
show the new English.

## Reviewing the workspace welcome

Open `/?welcome=1` to deliberately show the compact welcome card even after a
visitor chose not to see it automatically. Shared map, briefing, tour, and
field links keep the welcome card suppressed unless this explicit review flag
is used.
