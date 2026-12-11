import {enabledLanguages, plain} from "./catalog.js";
import {namespace, xsi} from "./pmd-xml.js";
import {fresh, validateState} from "./state.js";

export const maxBytes = 1024 * 1024;
const xmlns = "http://www.w3.org/2000/xmlns/";
const order = ["description", "exclude-pattern", "include-pattern", "rule"];

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function attributes(node, allowed, root = false) {
  for (const attr of node.attributes) {
    if (attr.namespaceURI === xmlns || (root && attr.namespaceURI === xsi && attr.localName === "schemaLocation")) continue;
    requireValid(!attr.namespaceURI && allowed.includes(attr.name), "Unsupported attribute " + attr.name + " on " + node.localName + ".");
  }
}

function children(node) {
  requireValid([...node.childNodes].every(child => child.nodeType === 1 || child.nodeType === 8 ||
    (child.nodeType === 3 && !child.textContent.trim())), "Unsupported content in " + node.localName + ".");
  return [...node.children];
}

function leaf(node, allowed = []) {
  attributes(node, allowed);
  requireValid([...node.childNodes].every(child => [3, 4, 8].includes(child.nodeType)), "Unsupported content in " + node.localName + ".");
  return node.textContent;
}

function inspectTree(root) {
  const nodes = [[root, 1]];
  let count = 0;
  while (nodes.length) {
    const [node, depth] = nodes.pop();
    requireValid(depth <= 12 && ++count <= 10000, "XML exceeds the nesting or element limit.");
    requireValid(node.namespaceURI === namespace, "Unexpected XML namespace on " + node.localName + ".");
    for (const child of node.children) nodes.push([child, depth + 1]);
  }
}

function propertyValues(list) {
  attributes(list, []);
  const entries = children(list);
  requireValid(entries.length, "A properties element must contain at least one property.");
  const values = new Map();
  for (const node of entries) {
    requireValid(node.localName === "property", "Unsupported properties element: " + node.localName + ".");
    attributes(node, ["name", "value"]);
    const name = node.getAttribute("name");
    const nested = children(node);
    requireValid(name && !values.has(name), "Missing or duplicate property: " + name + ".");
    requireValid(nested.length === 0 && node.hasAttribute("value") ||
      nested.length === 1 && nested[0].localName === "value" && !node.hasAttribute("value"),
    "Use one value for property " + name + ".");
    values.set(name, nested.length ? leaf(nested[0]) : node.getAttribute("value"));
  }
  return Object.fromEntries(values);
}

function expandRule(node, catalog) {
  attributes(node, ["ref"]);
  const ref = node.getAttribute("ref");
  const rule = catalog.byRef.get(ref);
  const group = /^category\/([a-z]+)\/([a-z]+)\.xml$/.exec(ref ?? "");
  const category = group && catalog.groups.get(group[1] + "/" + group[2]);
  requireValid(rule || category, "Unrecognized PMD reference: " + (ref ?? "(missing)") + ".");
  requireValid(enabledLanguages.includes((rule || category).language), "Unsupported language in " + ref + ".");
  const excluded = new Set();
  const entry = {properties: {}};
  let last = -1;
  for (const child of children(node)) {
    const index = ["priority", "properties", "exclude"].indexOf(child.localName);
    requireValid(index >= 0 && index >= last && (index !== last || index === 2),
      "Unsupported, duplicate or out-of-order " + child.localName + " on " + ref + ".");
    last = index;
    if (index === 0) {
      const value = leaf(child).trim();
      requireValid(/^[1-5]$/.test(value), "Invalid priority on " + ref + ".");
      entry.priority = Number(value);
    } else if (index === 1) {
      requireValid(rule, "Category-level property overrides are unsupported: " + ref + ".");
      entry.properties = propertyValues(child);
    } else {
      requireValid(category && !leaf(child, ["name"]).trim(), "Invalid category exclusion in " + ref + ".");
      const name = child.getAttribute("name");
      requireValid(category.rules.some(candidate => candidate.name === name) && !excluded.has(name),
        "Unknown or duplicate exclusion: " + name + ".");
      excluded.add(name);
    }
  }
  const rules = rule ? [rule] : category.rules.filter(candidate => !candidate.alias && !excluded.has(candidate.name));
  return rules.map(candidate => ({...entry, id: candidate.id}));
}

export function importXml(text, catalog) {
  requireValid(text.length <= maxBytes, "The XML exceeds the import size limit.");
  requireValid(!/<!\s*(DOCTYPE|ENTITY)\b/i.test(text), "DOCTYPE and ENTITY declarations are unsupported.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const root = doc.documentElement;
  requireValid(!doc.querySelector("parsererror"), "The XML is not well formed.");
  requireValid(root?.localName === "ruleset" && root.namespaceURI === namespace, "Use a PMD ruleset 2.0 XML file.");
  requireValid(![...doc.childNodes].some(node => node.nodeType === 7), "XML processing instructions are unsupported.");
  inspectTree(root);
  attributes(root, ["name"], true);
  const state = fresh(catalog.version);
  state.name = root.getAttribute("name") ?? "";
  state.description = "";
  let previous = -1;
  for (const node of children(root)) {
    const index = order.indexOf(node.localName);
    requireValid(index >= 0 && index >= previous && !(index === 0 && previous === 0), "Unsupported or out-of-order " + node.localName + ".");
    previous = index;
    if (index === 0) state.description = leaf(node);
    if (index === 1) state.exclude.push(leaf(node));
    if (index === 2) state.include.push(leaf(node));
    if (index === 3) state.selections.push(...expandRule(node, catalog));
  }
  state.languages = [...new Set(state.selections.map(item => catalog.byId.get(item.id).language))];
  state.step = "review";
  const errors = validateState(state, catalog);
  requireValid(!errors.length, errors.join("\n"));
  return state;
}

export function importConfig(raw, catalog) {
  const allowed = ["schema", "version", "languages", "name", "description", "include", "exclude", "selections", "split", "step"];
  requireValid(plain(raw) && Object.keys(raw).every(key => allowed.includes(key)), "Unsupported configuration schema or fields.");
  requireValid(!Array.isArray(raw.selections) || raw.selections.every(item =>
    plain(item) && Object.keys(item).every(key => ["id", "priority", "properties"].includes(key))), "Unsupported rule selection fields.");
  const errors = validateState(raw, catalog, {allowEmpty: true});
  requireValid(!errors.length, errors.join("\n"));
  return {...raw, step: "review"};
}

export async function readImport(file) {
  requireValid(file.size <= maxBytes, "Choose an XML or JSON file no larger than 1 MiB.");
  const text = await file.text();
  return file.name.toLowerCase().endsWith(".json") ? {config: JSON.parse(text)} : {xml: text};
}
