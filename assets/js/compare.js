import {languages} from "./catalog.js";

const sameList = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);
const valueFor = value => value === undefined ? "Not set" : String(value);

export function compareStates(current, candidate, catalog) {
  const left = new Map(current.selections.map(item => [item.id, item]));
  const right = new Map(candidate.selections.map(item => [item.id, item]));
  const rules = [];
  let added = 0;
  let removed = 0;
  let settings = 0;

  for (const rule of catalog.rules) {
    const before = left.get(rule.id);
    const after = right.get(rule.id);
    if (!before && !after) continue;
    if (!before) {
      added++;
      const changes = [];
      if (after.priority !== undefined) changes.push({name: "Priority", before: "Not set", after: String(after.priority)});
      for (const [name, value] of Object.entries(after.properties)) {
        changes.push({name, before: "Not set", after: String(value)});
      }
      rules.push({rule, kind: "added", before, after, changes});
      continue;
    }
    if (!after) {
      removed++;
      const changes = [];
      if (before.priority !== undefined) changes.push({name: "Priority", before: String(before.priority), after: "Not set"});
      for (const [name, value] of Object.entries(before.properties)) {
        changes.push({name, before: String(value), after: "Not set"});
      }
      rules.push({rule, kind: "removed", before, after, changes});
      continue;
    }
    const changes = [];
    if (before.priority !== after.priority) {
      changes.push({name: "Priority", before: valueFor(before.priority), after: valueFor(after.priority)});
    }
    const propertyNames = [...new Set([...Object.keys(before.properties), ...Object.keys(after.properties)])].sort();
    for (const name of propertyNames) {
      if (before.properties[name] !== after.properties[name]) {
        changes.push({name, before: valueFor(before.properties[name]), after: valueFor(after.properties[name])});
      }
    }
    settings += changes.length;
    if (changes.length) rules.push({rule, kind: "settings", before, after, changes});
  }

  const metadata = [];
  const add = (name, before, after) => metadata.push({name, before, after});
  if (current.name !== candidate.name) add("Ruleset name", current.name, candidate.name);
  if (current.description !== candidate.description) add("Description", current.description, candidate.description);
  const languageNames = state => state.languages.map(id => languages[id] ?? id).join(", ") || "None";
  if (!sameList(current.languages, candidate.languages)) add("Languages", languageNames(current), languageNames(candidate));
  for (const key of ["include", "exclude"]) {
    if (!sameList(current[key], candidate[key])) {
      add(key === "include" ? "Include patterns" : "Exclude patterns",
        current[key].join("\n") || "None", candidate[key].join("\n") || "None");
    }
  }
  if (current.split !== candidate.split) add("Output format",
    current.split ? "Separate XML per language" : "Combined PMD XML",
    candidate.split ? "Separate XML per language" : "Combined PMD XML");

  return {added, removed, settings, rules, metadata, total: added + removed + settings + metadata.length};
}

