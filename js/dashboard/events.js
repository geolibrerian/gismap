// The dashboard's typed event bus (spec §7.4). Every event carries its
// source widget, an id and a payload. A handler that publishes the same event
// type it is handling is ignored, so a chart that filters a map that filters
// the chart cannot loop.
export const DASHBOARD_EVENTS = Object.freeze([
  "map.extent.changed", "map.feature.selected", "chart.category.selected", "table.record.selected",
  "filter.changed", "filter.cleared", "story.stop.selected", "data.updated", "widget.config.changed", "dashboard.state.changed",
]);

export class DashboardEventBus {
  #listeners = new Map();
  #active = new Set();
  #sequence = 0;
  log = [];

  subscribe(type, listener) {
    if (!DASHBOARD_EVENTS.includes(type)) throw new Error(`Unknown dashboard event “${type}”.`);
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    this.#listeners.get(type).add(listener);
    return () => this.#listeners.get(type)?.delete(listener);
  }

  /** Returns the event, or null when suppressed as a loop. */
  publish(type, { source = null, payload = {}, context = {} } = {}) {
    if (!DASHBOARD_EVENTS.includes(type)) throw new Error(`Unknown dashboard event “${type}”.`);
    if (this.#active.has(type)) return null;
    const event = Object.freeze({ id: `e${++this.#sequence}`, type, source, payload, context, at: Date.now() });
    this.log.push({ id: event.id, type, source });
    if (this.log.length > 50) this.log.shift();
    this.#active.add(type);
    try {
      for (const listener of this.#listeners.get(type) || []) {
        try { listener(event); } catch (error) { console.error(`Dashboard ${type} handler failed`, error); }
      }
    } finally { this.#active.delete(type); }
    return event;
  }

  clear() { this.#listeners.clear(); }
}
