import {enabledLanguages, plain} from "./catalog.js";
import {patternError, propertyError, xmlSafe} from "./properties.js";

export const steps = ["engine", "categories", "rules", "configure", "review", "compare", "export"];
export const storageKey = "sf-rulestudio:state:v1";
export const draftTtlMs = 7 * 24 * 60 * 60 * 1000;

/** @typedef {{id:string,priority?:number,properties:Record<string,string>}} Selection */
/** @typedef {{schema:1,version:string,languages:string[],name:string,description:string,include:string[],exclude:string[],selections:Selection[],split:boolean,step:string}} StudioState */
export function fresh(version) {
  return {schema: 1, version, languages: [...enabledLanguages], name: "Salesforce Ruleset",
    description: "Salesforce static analysis rules.", include: [], exclude: [], selections: [], split: false, step: "engine"};
}

export function selection(state, id) {
  return state.selections.find(item => item.id === id);
}

export function choose(state, rules, checked) {
  const ids = new Set(rules.map(rule => rule.id));
  if (!checked) state.selections = state.selections.filter(item => !ids.has(item.id));
  else {
    const selected = new Set(state.selections.map(item => item.id));
    state.selections.push(...rules.filter(rule => !selected.has(rule.id)).map(rule => ({id: rule.id, properties: {}})));
  }
}

export function validateState(state, catalog, {allowEmpty = false, draft = false} = {}) {
  const errors = [];
  if (!plain(state) || state.schema !== 1 || state.version !== catalog.version ||
    !Array.isArray(state.languages) || !Array.isArray(state.selections) || !Array.isArray(state.include) ||
    !Array.isArray(state.exclude) || typeof state.split !== "boolean" || !steps.includes(state.step) ||
    typeof state.name !== "string" || typeof state.description !== "string") return ["Invalid configuration schema or PMD version."];
  if (state.languages.length === 0 && !draft || new Set(state.languages).size !== state.languages.length ||
    state.languages.some(language => !enabledLanguages.includes(language))) errors.push("Select at least one supported PMD language.");
  if (!draft && (!xmlSafe(state.name) || !state.name.trim())) errors.push("Enter a valid ruleset name.");
  if (!draft && (!xmlSafe(state.description) || !state.description.trim())) errors.push("Enter a valid description.");
  if (!draft && !allowEmpty && !state.selections.length) errors.push("Select at least one rule.");
  for (const list of [state.include, state.exclude]) {
    for (const value of list) {
      if (typeof value !== "string" || (!draft && patternError(value))) errors.push("Invalid file pattern: " + String(value));
    }
  }
  const seen = new Set();
  for (const item of state.selections) {
    if (!plain(item) || typeof item.id !== "string" || !plain(item.properties)) {
      errors.push("Invalid rule selection.");
      continue;
    }
    const rule = catalog.byId.get(item.id);
    if (!rule || !state.languages.includes(rule.language)) errors.push("Unavailable rule: " + item.id);
    if (seen.has(item.id)) errors.push("Duplicate rule: " + item.id);
    seen.add(item.id);
    if (item.priority !== undefined && (!Number.isInteger(item.priority) || item.priority < 1 || item.priority > 5)) {
      errors.push("Priority must be between 1 and 5 for " + (rule?.name ?? item.id) + ".");
    }
    for (const [name, value] of Object.entries(item.properties)) {
      const prop = rule?.properties.find(entry => entry.name === name);
      const error = !prop ? "Unknown property." : typeof value !== "string" ? "Invalid value." :
        draft ? "" : propertyError(prop, value);
      if (error) errors.push((rule?.name ?? item.id) + " / " + name + ": " + error);
    }
  }
  return errors;
}

export function saveState(state, store, now = Date.now()) {
  try {
    (store ?? globalThis.localStorage).setItem(storageKey, JSON.stringify({savedAt: now, state}));
    return true;
  } catch {
    return false;
  }
}

export function readState(store, now = Date.now()) {
  try {
    const target = store ?? globalThis.localStorage;
    const raw = target.getItem(storageKey);
    if (raw === null) return null;
    const saved = JSON.parse(raw);
    if (!Number.isFinite(saved?.savedAt) || saved.savedAt > now || now - saved.savedAt >= draftTtlMs ||
      !plain(saved.state)) {
      target.removeItem(storageKey);
      return null;
    }
    return saved.state;
  } catch {
    try { (store ?? globalThis.localStorage).removeItem(storageKey); } catch {}
    return null;
  }
}

export function migrate(state, source, target) {
  const next = {...state, version: target.version, selections: []};
  const losses = [];
  for (const item of state.selections) {
    const old = source.byId.get(item.id);
    const rule = target.byRef.get(old.ref);
    if (!rule) {
      losses.push(old.name + " is unavailable.");
      continue;
    }
    const migrated = {...item, id: rule.id, properties: {}};
    for (const [name, value] of Object.entries(item.properties)) {
      const prop = rule.properties.find(entry => entry.name === name);
      const previous = old.properties.find(entry => entry.name === name);
      if (prop?.type !== previous?.type || propertyError(prop, value)) losses.push(old.name + " / " + name + " cannot be carried over.");
      else migrated.properties[name] = value;
    }
    next.selections.push(migrated);
  }
  return {next, losses};
}
