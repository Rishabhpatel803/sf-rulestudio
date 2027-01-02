import {enabledLanguages} from "./catalog.js";
import {validateState} from "./state.js";

export const namespace = "http://pmd.sourceforge.net/ruleset/2.0.0";
export const xsi = "http://www.w3.org/2001/XMLSchema-instance";

/** Validate the XML structures emitted by RuleStudio against PMD's ruleset 2.0.0 XSD. */
export function validateGeneratedXml(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) return ["The generated XML is not well formed."];
  const problems = [];
  const root = doc.documentElement;
  const children = node => [...node.children].map(child => child.localName);
  const checkSequence = (node, allowed, label) => {
    let previous = -1;
    for (const child of [...node.children]) {
      const position = allowed.indexOf(child.localName);
      if (child.namespaceURI !== namespace || position < 0) {
        problems.push(label + ": unexpected <" + child.localName + "> element.");
      } else if (position < previous) {
        problems.push(label + ": <" + child.localName + "> is out of schema order.");
      } else previous = position;
    }
  };
  if (root.localName !== "ruleset" || root.namespaceURI !== namespace) {
    return ["The generated document must use the PMD ruleset 2.0.0 <ruleset> root."];
  }
  if (!root.hasAttribute("name")) problems.push("<ruleset> requires a name attribute.");
  checkSequence(root, ["description", "exclude-pattern", "include-pattern", "rule"], "<ruleset>");
  const rootChildren = children(root);
  if (rootChildren.filter(name => name === "description").length !== 1) problems.push("<ruleset> requires exactly one <description>.");
  if (!rootChildren.includes("rule")) problems.push("<ruleset> requires at least one <rule>.");
  [...root.children].filter(node => node.localName === "rule").forEach((rule, index) => {
    const label = "<rule> " + (index + 1);
    checkSequence(rule, ["description", "priority", "properties", "exclude", "example"], label);
    const ruleChildren = children(rule);
    for (const name of ["description", "priority", "properties"]) {
      if (ruleChildren.filter(child => child === name).length > 1) problems.push(label + " allows at most one <" + name + ">.");
    }
    [...rule.children].filter(node => node.localName === "properties").forEach(properties => {
      const entries = [...properties.children];
      if (!entries.length) problems.push(label + " <properties> requires at least one <property>.");
      for (const property of entries) {
        if (property.localName !== "property" || property.namespaceURI !== namespace) {
          problems.push(label + " <properties> only allows <property> elements.");
          continue;
        }
        if (!property.hasAttribute("name")) problems.push(label + " <property> requires a name attribute.");
        const values = [...property.children];
        if (values.some(child => child.localName !== "value" || child.namespaceURI !== namespace) ||
            values.filter(child => child.localName === "value").length > 1) {
          problems.push(label + " <property> allows at most one <value> element.");
        }
      }
    });
  });
  return problems;
}

export function generateXml(state, catalog, language) {
  const errors = validateState(state, catalog);
  if (language && !enabledLanguages.includes(language)) errors.push("Unsupported output language.");
  if (errors.length) throw new Error(errors.join("\n"));
  const linked = new Map(state.selections.map(item => [item.id, item]));
  const rules = catalog.rules.filter(rule => linked.has(rule.id) && (!language || rule.language === language));
  if (!rules.length) throw new Error("Select a rule for this output.");
  const doc = document.implementation.createDocument(namespace, "ruleset");
  const root = doc.documentElement;
  root.setAttribute("name", state.name);
  root.setAttributeNS(xsi, "xsi:schemaLocation", namespace + " https://pmd.sourceforge.io/ruleset_2_0_0.xsd");
  function append(parent, tag, depth, value) {
    const node = doc.createElementNS(namespace, tag);
    if (value !== undefined) node.textContent = value;
    parent.append(doc.createTextNode("\n" + "  ".repeat(depth)), node);
    return node;
  }
  function pad(node, depth) {
    node.append(doc.createTextNode("\n" + "  ".repeat(depth)));
  }
  append(root, "description", 1, state.description);
  for (const value of state.exclude) append(root, "exclude-pattern", 1, value);
  for (const value of state.include) append(root, "include-pattern", 1, value);
  for (const rule of rules) {
    const item = linked.get(rule.id);
    const entry = append(root, "rule", 1);
    entry.setAttribute("ref", rule.ref);
    if (item.priority !== undefined) append(entry, "priority", 2, item.priority);
    const properties = Object.keys(item.properties).sort();
    if (properties.length) {
      const list = append(entry, "properties", 2);
      for (const name of properties) {
        const prop = append(list, "property", 3);
        prop.setAttribute("name", name);
        const descriptor = rule.properties.find(item => item.name === name);
        if (descriptor.serialization === "text") {
          append(prop, "value", 4, item.properties[name]);
          pad(prop, 3);
        } else prop.setAttribute("value", item.properties[name]);
      }
      pad(list, 2);
    }
    if (item.priority !== undefined || properties.length) pad(entry, 1);
  }
  pad(root, 0);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(doc) + "\n";
  const schemaProblems = validateGeneratedXml(xml);
  if (schemaProblems.length) throw new Error("Generated PMD XML failed schema validation:\n" + schemaProblems.join("\n"));
  return xml;
}

export function outputPlans(state, catalog) {
  if (!state.split) return [{filename: "salesforce-ruleset.xml"}];
  return enabledLanguages.filter(language => state.selections.some(item => catalog.byId.get(item.id)?.language === language))
    .map(language => ({language, filename: language + "-ruleset.xml"}));
}
