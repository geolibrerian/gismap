// Names that the app keeps in lists of data, such as marker symbols, effects,
// analyses and chart types, in the interface language. The lists stay in
// English, because projects, links, assistants and the API use them. Each name
// has an entry under "list" in its namespace, keyed by its own English words;
// tests/i18n-locales.test.mjs checks that every list has all of its entries.
import { t } from "./i18n/index.js?v=0.131.0-discover-language";

export const listKey = (english) => `list.${english.toLowerCase().replaceAll("&", "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/^-|-$/g, "")}`;

/** `english` from one of the lists in `namespace`, in the interface language. */
export const listed = (namespace, english) => (english ? t(`${namespace}:${listKey(english)}`, { defaultValue: english }) : "");
