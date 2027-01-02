// The Starter Catalog's words in the interface language. English stays in
// js/catalog.js and js/example-projects.js, and a provider's name is the same in
// every language. CATALOG_TEXT lists every [key, English] pair, so that
// tests/i18n-locales.test.mjs can match them with locales/en/datasets.json.
import { POPULAR_SERVICES } from "./catalog.js?v=0.122.0-movement";
import { EXAMPLE_PROJECTS } from "./example-projects.js?v=0.103.7-christmas";
import { t } from "./i18n/index.js?v=0.131.0-discover-language";

const text = (key, english) => t(`datasets:${key}`, { defaultValue: english });
const kindKey = (kind) => `kind.${kind.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
// A layer named after its dataset uses the dataset's title.
const partKey = (service, part, index, title) => (title === service.title ? `service.${service.id}.title` : `service.${service.id}.${part}${index + 1}`);

/** A dataset (POPULAR_SERVICES) with its title, description, layer names and chart titles in the interface language. */
export function serviceText(service) {
  const parts = (part) => service[part]?.map((item, index) => (item.title ? { ...item, title: text(partKey(service, part, index, item.title), item.title) } : item));
  return {
    ...service,
    title: text(`service.${service.id}.title`, service.title),
    description: text(`service.${service.id}.description`, service.description),
    ...(service.layers ? { layers: parts("layers") } : {}),
    ...(service.charts ? { charts: parts("charts") } : {}),
  };
}

/** An example project (EXAMPLE_PROJECTS) with its kind, title and description in the interface language. */
export const exampleText = (example) => ({
  ...example,
  kind: text(kindKey(example.kind), example.kind),
  title: text(`project.${example.id}.title`, example.title),
  description: text(`project.${example.id}.description`, example.description),
});

export const CATALOG_TEXT = Object.freeze([...new Map([
  ...POPULAR_SERVICES.flatMap((service) => [
    [`service.${service.id}.title`, service.title],
    [`service.${service.id}.description`, service.description],
    ...["layers", "charts"].flatMap((part) => (service[part] || []).flatMap((item, index) => (item.title ? [[partKey(service, part, index, item.title), item.title]] : []))),
  ]),
  ...EXAMPLE_PROJECTS.flatMap((example) => [
    [kindKey(example.kind), example.kind],
    [`project.${example.id}.title`, example.title],
    [`project.${example.id}.description`, example.description],
  ]),
])]);
