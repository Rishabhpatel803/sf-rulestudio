/** @typedef {{name:string,type:string,description:string,defaultValue:string,min?:number,max?:number,options?:string[],serialization:'attribute'|'text'}} Property */
/** @typedef {{id:string,engine:'pmd',language:string,version:string,category:string,categoryName:string,name:string,ref:string,description:string,message:string,priority:number,examples:string[],tags:string[],deprecated:boolean,documentation:string,properties:Property[]}} Rule */
export const languages = {apex: "Apex", visualforce: "Visualforce", html: "HTML"};
export const enabledLanguages = ["apex", "visualforce", "html"];
export const propertyTypes = ["string", "integer", "number", "boolean", "regex", "enum", "list", "unknown"];
const base = new URL("../../repository/", import.meta.url);
const caches = new Map();

async function json(path) {
  const response = await fetch(new URL(path, base));
  if (!response.ok) throw new Error("Could not load " + path + " (HTTP " + response.status + ").");
  return response.json();
}

export function plain(value) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

function strings(value) {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

export async function loadManifest() {
  const manifest = await json("manifest.json");
  if (manifest.schema !== 1 || !strings(manifest.pmd) || !manifest.pmd.every(v => /^\d+\.\d+\.\d+$/.test(v)) ||
    new Set(manifest.pmd).size !== manifest.pmd.length || !manifest.pmd.includes(manifest.defaultVersion)) {
    throw new Error("Invalid engine manifest.");
  }
  return manifest;
}

export async function loadPresets() {
  const presets = await json("presets.json");
  if (!plain(presets)) throw new Error("Invalid preset data.");
  return presets;
}

export function indexCatalog(data, version) {
  if (data.schema !== 1 || data.engine !== "pmd" || data.version !== version || !Array.isArray(data.rules)) {
    throw new Error("Catalog version or schema does not match.");
  }
  const byId = new Map();
  const byRef = new Map();
  const groups = new Map();
  for (const rule of data.rules) {
    if (!plain(rule) || !Object.hasOwn(languages, rule.language) || rule.version !== version || rule.engine !== "pmd" ||
      ![rule.name, rule.category, rule.categoryName, rule.description, rule.message, rule.documentation].every(value => typeof value === "string") ||
      !/^\w+$/u.test(rule.name) || !/^[a-z]+$/.test(rule.category) ||
      rule.ref !== "category/" + rule.language + "/" + rule.category + ".xml/" + rule.name ||
      rule.id !== "pmd:" + rule.language + ":" + version + ":" + rule.ref || byId.has(rule.id) ||
      !Number.isInteger(rule.priority) || rule.priority < 1 || rule.priority > 5 ||
      typeof rule.deprecated !== "boolean" || !strings(rule.examples) || !strings(rule.tags) || !Array.isArray(rule.properties)) {
      throw new Error("Invalid or duplicate rule in catalog.");
    }
    const names = new Set();
    for (const prop of rule.properties) {
      if (!plain(prop) || typeof prop.name !== "string" || !/^[A-Za-z]\w*$/.test(prop.name) || names.has(prop.name) ||
        !propertyTypes.includes(prop.type) || !["attribute", "text"].includes(prop.serialization) ||
        typeof prop.defaultValue !== "string" || typeof prop.description !== "string" ||
        (prop.type === "enum" && (!strings(prop.options) || !prop.options.includes(prop.defaultValue))) ||
        (prop.min !== undefined && !Number.isFinite(prop.min)) || (prop.max !== undefined && !Number.isFinite(prop.max)) ||
        (prop.min !== undefined && prop.max !== undefined && prop.min > prop.max)) {
        throw new Error("Invalid property metadata for " + rule.name + ".");
      }
      names.add(prop.name);
      if (prop.options) Object.freeze(prop.options);
      Object.freeze(prop);
    }
    byId.set(rule.id, rule);
    byRef.set(rule.ref, rule);
    const key = rule.language + "/" + rule.category;
    if (!groups.has(key)) groups.set(key, {key, language: rule.language, name: rule.categoryName, rules: []});
    groups.get(key).rules.push(rule);
    Object.freeze(rule.properties);
    Object.freeze(rule.tags);
    Object.freeze(rule.examples);
    Object.freeze(rule);
  }
  for (const group of groups.values()) {
    Object.freeze(group.rules);
    Object.freeze(group);
  }
  const omissions = data.apexPolicyOmissions ?? [];
  if (!strings(omissions)) throw new Error("Invalid Apex policy compatibility list.");
  return {version, rules: Object.freeze(data.rules), byId, byRef, groups, apexPolicyOmissions: Object.freeze(omissions)};
}

export async function readApexPolicy(catalog) {
  const response = await fetch(new URL("pmd/" + catalog.version + "/apex/apexpmdruleset.xml", base));
  if (!response.ok) throw new Error("The Apex ruleset could not be loaded.");
  return response.text();
}

export async function loadCatalog(version, manifest) {
  if (!manifest.pmd.includes(version)) throw new Error("PMD " + version + " is unavailable.");
  if (!caches.has(version)) caches.set(version, indexCatalog(await json("pmd/" + version + "/catalog.json"), version));
  return caches.get(version);
}

export function documentationUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password &&
      ["docs.pmd-code.org", "pmd.github.io", "developer.salesforce.com"].includes(url.hostname) ? url.href : "";
  } catch { return ""; }
}
