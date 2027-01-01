import {documentationUrl, enabledLanguages, languages, readApexPolicy} from "./catalog.js";
import {copyXml, download, highlightXml} from "./export.js";
import {importXml} from "./import.js";
import {compareStates} from "./compare.js";
import {generateXml, outputPlans} from "./pmd-xml.js";
import {patternError, propertyError} from "./properties.js";
import {selectLabel, stepInfo} from "./words.js";
import {choose, selection, steps, validateState} from "./state.js";

export function element(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "checked" || key === "value" || key === "open") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter(child => child !== undefined && child !== null));
  return node;
}

const h = element;
const button = (text, onclick, attributes = {}) => h("button", {type: "button", onclick, ...attributes}, text);
const muted = text => h("p", {class: "muted"}, text);
const empty = text => h("p", {class: "empty"}, text);
const available = rule => rule.properties.filter(prop => prop.type !== "unknown");
const active = (state, catalog) => catalog.rules.filter(rule => state.languages.includes(rule.language));
const selected = (state, catalog) => active(state, catalog).filter(rule => selection(state, rule.id));
const delay = action => {
  let timer;
  return () => { clearTimeout(timer); timer = setTimeout(action, 125); };
};

function select(options, value, onChange) {
  const control = h("select", {onchange: event => onChange(event.target.value)},
    ...options.map(([key, text]) => {
      const option = h("option", {value: key}, text);
      option.setAttribute("value", key);
      return option;
    }));
  control.value = value;
  return control;
}

function filter(label, control) {
  return h("label", {class: "field"}, h("span", {}, label), control);
}

function searchInput(placeholder) {
  return h("input", {type: "search", placeholder, "aria-label": placeholder});
}

function checkbox(checked, change, options = {}) {
  return h("input", {type: "checkbox", checked, onchange: event => change(event.target.checked), ...options});
}

function choice(title, description, checked, onChange) {
  return h("label", {class: "choice"}, checkbox(checked, onChange),
    h("span", {}, h("strong", {}, title), h("small", {}, description)));
}

function renderEngine(ctx) {
  const {state, catalog, presets, update, confirm, importRuleset} = ctx;
  const engineChoices = enabledLanguages.map(language => {
    const count = catalog.rules.filter(rule => rule.language === language).length;
    return choice(languages[language] + " PMD", count + " rules · PMD ruleset XML",
      state.languages.includes(language), async checked => {
        const rules = selected(state, catalog).filter(rule => rule.language === language);
        if (!checked && rules.length && !await confirm("Remove " + languages[language] + "?", "This removes " + rules.length + " selected rules and their overrides.", "Remove rules")) {
          ctx.render();
          return;
        }
        state.languages = checked ? [...state.languages, language] : state.languages.filter(id => id !== language);
        if (!checked) choose(state, rules, false);
        update(true);
      });
  });
  const presetNames = Object.keys(presets);
  const preset = select([["", "Custom"], ...presetNames.map(name => [name, name])], "", () => {});
  const apply = button("Apply preset", async () => {
    const name = preset.value;
    if (!Object.hasOwn(presets, name)) return;
    if (state.selections.length && !await confirm("Apply " + name + "?", "This replaces the current selections and overrides for your enabled languages.", "Apply preset")) return;
    state.selections = [];
    const refs = new Set(presets[name]);
    choose(state, active(state, catalog).filter(rule => refs.has(rule.ref)), true);
    update();
    ctx.status(name + " applied. " + state.selections.length + " rules selected.");
  }, {disabled: true});
  preset.addEventListener("change", () => { apply.disabled = !preset.value || !state.languages.length; });
  const applyApex = button("Apply Apex ruleset", async () => {
    if (selected(state, catalog).some(rule => rule.language === "apex") &&
        !await confirm("Apply Apex ruleset?", "This replaces current Apex selections, priorities and properties.", "Apply Apex ruleset")) return;
    applyApex.disabled = true;
    try {
      const policy = importXml(await readApexPolicy(catalog), catalog);
      const otherRules = state.selections.filter(item => catalog.byId.get(item.id).language !== "apex");
      if (!state.languages.includes("apex")) state.languages = ["apex", ...state.languages];
      state.selections = [...policy.selections, ...otherRules];
      update(true);
      ctx.showNotice("Applied the Apex ruleset. Edit priorities and properties in Configure.", "success");
      ctx.status("Apex ruleset applied.");
    } catch (error) {
      ctx.showNotice(error.message);
    } finally {
      applyApex.disabled = false;
    }
  });
  return h("div", {class: "stack"},
    h("fieldset", {}, h("legend", {}, "Analysis engines"), h("div", {class: "choice-list"}, ...engineChoices)),
    h("fieldset", {}, h("legend", {}, "Starting preset"),
      muted("Use a curated starting point or build a custom selection."), h("div", {class: "button-row"},
        h("label", {class: "visually-hidden", for: "preset"}, "Starting preset"), Object.assign(preset, {id: "preset"}), apply)),
    h("fieldset", {}, h("legend", {}, "Import an existing ruleset"),
      muted("Load a PMD ruleset XML file. References must be available in the selected PMD version."),
      h("div", {class: "button-row"}, button("Import PMD XML", importRuleset))),
    h("fieldset", {}, h("legend", {}, "Your Apex ruleset"),
      muted("Loads the priorities and properties from your supplied Apex ruleset for this PMD version."),
      catalog.apexPolicyOmissions.length ? h("p", {class: "compatibility-note"},
        "Unavailable in PMD " + catalog.version + " · " + catalog.apexPolicyOmissions.join(", ")) : null,
      h("div", {class: "button-row"}, applyApex)));
}

function categoryName(group) {
  return languages[group.language] + " / " + group.name;
}

function renderCategories(ctx) {
  const {state, catalog, update} = ctx;
  const search = searchInput("Search categories");
  const list = h("div", {class: "categories"});
  const groups = [...catalog.groups.values()].filter(group => state.languages.includes(group.language));
  const visible = () => groups.filter(group => categoryName(group).toLowerCase().includes(search.value.toLowerCase().trim()));
  const refresh = () => {
    for (const row of list.children) row.refreshCount?.();
    update();
  };
  function draw() {
    list.replaceChildren();
    for (const group of visible()) {
      const count = h("span", {class: "row-count"});
      const toggle = checkbox(false, checked => {
        choose(state, group.rules, checked);
        refresh();
      });
      const row = h("div", {class: "entry category-row"},
        h("label", {class: "rule-name"}, toggle, h("strong", {}, categoryName(group))), count);
      row.refreshCount = () => {
        const total = group.rules.filter(rule => selection(state, rule.id)).length;
        toggle.checked = total === group.rules.length;
        toggle.indeterminate = total > 0 && !toggle.checked;
        count.textContent = total + " of " + group.rules.length + " selected";
      };
      row.refreshCount();
      list.append(row);
    }
    if (!list.children.length) list.append(empty("No categories match. Change your search or enable a PMD language."));
  }
  search.addEventListener("input", delay(draw));
  draw();
  return h("div", {class: "stack"}, h("div", {class: "filters"}, search,
    button("Select shown", () => { choose(state, visible().flatMap(group => group.rules), true); refresh(); }),
    button("Clear shown", () => { choose(state, visible().flatMap(group => group.rules), false); refresh(); })), list);
}

function renderRules(ctx) {
  const {state, catalog, update, filters} = ctx;
  const rules = active(state, catalog);
  const tags = [...new Set(rules.flatMap(rule => rule.tags))].sort();
  const search = searchInput("Search rules");
  search.value = filters.query;
  const rows = h("div", {class: "rules"});
  const tally = h("p", {class: "row-count", "aria-live": "polite"});
  const controls = (name, options) => filter(name, select(options, filters[name], value => {
    filters[name] = value;
    draw();
  }));
  const groups = [...catalog.groups.values()].filter(group => state.languages.includes(group.language));
  if (filters.Category && !groups.some(group => group.key === filters.Category)) filters.Category = "";
  if (filters.Tag && !tags.includes(filters.Tag)) filters.Tag = "";
  function draw() {
    const query = filters.query.toLowerCase().trim();
    const matching = rules.filter(rule => {
      const item = selection(state, rule.id);
      return (!filters.Category || rule.language + "/" + rule.category === filters.Category) &&
        (!filters.Priority || String(item?.priority ?? rule.priority) === filters.Priority) &&
        (!filters.Tag || rule.tags.includes(filters.Tag)) &&
        (!filters.Selection || Boolean(item) === (filters.Selection === "selected")) &&
        (!query || [rule.name, rule.categoryName, rule.description, ...rule.tags].join(" ").toLowerCase().includes(query));
    });
    rows.replaceChildren(...matching.map(rule => ruleRow(rule, state, checked => {
      choose(state, [rule], checked);
      update();
      if (filters.Selection) {
        draw();
        search.focus({preventScroll: true});
        ctx.status(rule.name + (checked ? " selected." : " cleared."));
      }
    })));
    if (!matching.length) rows.append(empty("No rules match these filters."));
    tally.textContent = matching.length + " of " + rules.length + " rules";
  }
  search.addEventListener("input", () => { filters.query = search.value; });
  search.addEventListener("input", delay(draw));
  draw();
  return h("div", {class: "stack"}, search, h("div", {class: "filters"},
    controls("Category", [["", "All categories"], ...groups.map(group => [group.key, categoryName(group)])]),
    controls("Priority", [["", "All priorities"], ...[1, 2, 3, 4, 5].map(p => [String(p), selectLabel(p)])]),
    controls("Tag", [["", "All tags"], ...tags.map(tag => [tag, tag])]),
    controls("Selection", [["", "All rules"], ["selected", "Selected"], ["unselected", "Unselected"]])), tally, rows);
}

function ruleRow(rule, state, change) {
  const item = selection(state, rule.id);
  const url = documentationUrl(rule.documentation);
  const summary = rule.description.replace(/\s+/g, " ");
  const abbreviated = summary.length > 150 ? summary.slice(0, 150).replace(/\s+\S*$/, "") + "…" : summary;
  const details = h("details", {class: "rule-details"}, h("summary", {}, "Rule details"),
    h("p", {}, categoryName({language: rule.language, name: rule.categoryName})),
    rule.deprecated ? h("p", {class: "warning"}, "Deprecated. PMD may remove this rule in a later version. Check its documentation for alternatives.") : null,
    h("p", {}, rule.description),
    rule.message ? h("p", {class: "muted"}, "PMD message · " + rule.message) : null,
    ...rule.examples.map(example => h("pre", {tabindex: 0, "aria-label": rule.name + " example"}, example)),
    url ? h("a", {href: url, target: "_blank", rel: "noopener noreferrer"}, "PMD documentation") : null);
  return h("article", {class: "entry"}, h("div", {class: "rule-top"},
    h("label", {class: "rule-name"}, checkbox(Boolean(item), change), h("code", {}, rule.name)),
    h("span", {class: "row-count"}, "P" + (item?.priority ?? rule.priority) + " · " + available(rule).length + " properties"),
    rule.deprecated ? h("span", {class: "warning"}, "Deprecated") : null),
    h("p", {class: "rule-description"}, abbreviated), details);
}

function field(label, control, detail, error, reset) {
  const id = control.id;
  const help = detail ? h("small", {id: id + "-hint"}, detail) : null;
  if (error) error.id = id + "-error";
  const ids = [help?.id, error?.id].filter(Boolean);
  if (ids.length) control.setAttribute("aria-describedby", ids.join(" "));
  return h("div", {class: "field"}, h("label", {for: id}, label), control, help, error, reset);
}

function propertyEditor(rule, descriptor, item, id, update) {
  const {name, type, defaultValue, min, max, options} = descriptor;
  const error = h("small", {class: "error", hidden: true, "aria-live": "polite"});
  let control;
  function refresh() {
    const problem = Object.hasOwn(item.properties, name) ? propertyError(descriptor, item.properties[name]) : "";
    error.textContent = problem;
    error.hidden = !problem;
    control.setAttribute("aria-invalid", String(Boolean(problem)));
  }
  function change(value) {
    item.properties[name] = value;
    refresh();
    update();
  }
  const current = item.properties[name] ?? defaultValue;
  if (type === "boolean") control = checkbox(current === "true", value => change(String(value)));
  else if (type === "enum") control = select(options.map(value => [value, value]), current, change);
  else {
    const numeric = type === "integer" || type === "number";
    control = h("input", {type: numeric ? "number" : "text", step: type === "number" ? "any" : numeric ? "1" : undefined,
      value: current, min, max, oninput: event => change(event.target.value)});
  }
  control.id = id;
  refresh();
  const reset = button("Reset " + name, () => {
    delete item.properties[name];
    if (type === "boolean") control.checked = defaultValue === "true";
    else control.value = defaultValue;
    refresh();
    update();
  }, {"aria-label": "Reset " + rule.name + " " + name, class: "reset-property"});
  const hint = [
    descriptor.description, "PMD default · " + (defaultValue || "Empty"),
    ...(descriptor.constraints ?? []),
    type === "regex" ? "Java regular expression" : type === "list" ? "PMD comma-separated list" : "",
  ].filter(Boolean).join(" · ");
  return field(name, control, hint, error, reset);
}

function renderConfiguration(ctx) {
  const {state, catalog, update} = ctx;
  const rules = selected(state, catalog);
  const details = rules.map((rule, index) => {
    const item = selection(state, rule.id);
    const selector = select([["", "Default (" + rule.priority + ")"], ...[1, 2, 3, 4, 5].map(p => [String(p), selectLabel(p)])],
      item.priority === undefined ? "" : String(item.priority), value => {
        if (value) item.priority = Number(value);
        else delete item.priority;
        update();
      });
    selector.id = "priority-" + index;
    const properties = available(rule);
    const unavailable = rule.properties.filter(prop => prop.type === "unknown");
    return h("details", {class: "config-rule", open: index === 0 || Object.keys(item.properties).length > 0},
      h("summary", {}, h("code", {class: "rule-id"}, rule.name), " · " + properties.length + " editable properties"),
      h("div", {class: "stack"}, field("Priority", selector, "PMD default is " + rule.priority + ". Level 1 is highest and level 5 is lowest."),
        ...properties.map((prop, i) => propertyEditor(rule, prop, item, "prop-" + index + "-" + i, update)),
        unavailable.length ? muted("Unavailable editors · " + unavailable.map(prop => prop.name).join(", ")) : null));
  });
  const search = searchInput("Search selected rules or properties");
  const noMatches = empty("No selected rules match this search.");
  noMatches.hidden = true;
  search.addEventListener("input", delay(() => {
    const query = search.value.trim().toLowerCase();
    details.forEach((panel, index) => {
      const rule = rules[index];
      const text = [rule.name, ...available(rule).map(prop => prop.name)].join(" ").toLowerCase();
      panel.hidden = !text.includes(query);
    });
    noMatches.hidden = details.some(panel => !panel.hidden);
  }));
  return h("div", {class: "stack"}, details.length ? search : null, ...details, noMatches,
    details.length ? null : empty("Select rules before configuring overrides."),
    h("fieldset", {class: "stack"}, h("legend", {}, "File patterns"),
      ...["exclude", "include"].map(kind => {
        const control = h("textarea", {rows: 2});
        control.id = kind + "-patterns";
        control.value = state[kind].join("\n");
        const error = h("small", {class: "error", hidden: true, "aria-live": "polite"});
        const refresh = () => {
          error.textContent = state[kind].map(patternError).find(Boolean) ?? "";
          error.hidden = !error.textContent;
          control.setAttribute("aria-invalid", String(!error.hidden));
        };
        control.addEventListener("input", () => {
          state[kind] = control.value.split(/\r?\n/).filter(value => value.trim());
          refresh();
          update();
        });
        refresh();
        return field(kind === "exclude" ? "Exclude paths" : "Include paths", control,
          "Optional. Enter one Java regular expression per line.", error);
      })));
}

function renderReview(ctx) {
  const {state, catalog, confirm, update, render, status} = ctx;
  const title = h("input", {id: "ruleset-name", value: state.name});
  const description = h("textarea", {id: "ruleset-description", rows: 3});
  description.value = state.description;
  const errors = h("div", {role: "alert", "aria-live": "polite"});
  const filenames = h("p", {class: "muted"});
  const preview = h("details", {class: "config-rule"});
  const previewContents = h("div", {class: "stack"});
  preview.append(h("summary", {}, "Preview XML"), previewContents);
  function refreshPreview() {
    if (preview.hidden || !preview.open) return;
    previewContents.replaceChildren(...outputPlans(state, catalog).map(plan =>
      h("section", {}, h("h3", {}, plan.filename), xmlPreview(generateXml(state, catalog, plan.language), plan.filename))));
  }
  preview.addEventListener("toggle", refreshPreview);
  const refresh = () => {
    const problems = validateState(state, catalog);
    const outputs = outputPlans(state, catalog);
    if (!problems.length) {
      for (const plan of outputs) {
        try { generateXml(state, catalog, plan.language); }
        catch (error) {
          problems.push(...String(error.message).split("\n").map(line => line.trim()).filter(Boolean));
        }
      }
    }
    errors.replaceChildren(...problems.map(problem => h("p", {class: "error"}, problem)));
    filenames.textContent = outputs.length ? "Output · " + outputs.map(plan => plan.filename).join(", ") : "";
    preview.hidden = problems.length > 0;
    refreshPreview();
    update();
  };
  title.addEventListener("input", () => { state.name = title.value; refresh(); });
  description.addEventListener("input", () => { state.description = description.value; refresh(); });
  const format = select([["combined", "Combined PMD XML"], ["split", "Separate XML per language"]], state.split ? "split" : "combined", value => {
    state.split = value === "split";
    refresh();
  });
  format.id = "output-format";
  const groups = [...catalog.groups.values()].map(group => {
    const rules = group.rules.filter(rule => selection(state, rule.id));
    return rules.length ? h("details", {class: "config-rule"}, h("summary", {}, categoryName(group) + " · " + rules.length),
      h("ul", {}, ...rules.map(rule => {
        const item = selection(state, rule.id);
        return h("li", {}, h("code", {class: "rule-id"}, rule.name),
          item.priority !== undefined ? " · priority " + rule.priority + " → " + item.priority : "",
          rule.deprecated ? " · deprecated" : "",
          ...Object.entries(item.properties).map(([name, value]) => h("p", {}, name + " = " + value)));
      }))) : null;
  });
  const deprecated = selected(state, catalog).filter(rule => rule.deprecated).length;
  const javaPatterns = state.include.length || state.exclude.length || state.selections.some(item =>
    Object.keys(item.properties).some(name => catalog.byId.get(item.id)?.properties.some(prop => prop.name === name && prop.type === "regex")));
  const overridden = state.selections.filter(item => item.priority !== undefined || Object.keys(item.properties).length);
  const resetSettings = button("Reset all rule settings to PMD defaults", async () => {
    if (!overridden.length || !await confirm("Reset rule settings?",
      "This clears custom priorities and property overrides for " + overridden.length + " selected rules and returns them to PMD defaults. Rule selections and other ruleset settings will be kept.",
      "Reset rule settings")) return;
    for (const item of state.selections) {
      delete item.priority;
      item.properties = {};
    }
    status("Rule settings reset to PMD defaults for " + overridden.length + " rules.");
    render();
  }, {disabled: !overridden.length});
  const resetPanel = h("section", {class: "config-rule stack"}, h("h2", {}, "Rule settings"),
    muted(overridden.length ? overridden.length + " selected " + (overridden.length === 1 ? "rule has" : "rules have") + " custom settings. Reset them together to the PMD catalog defaults."
      : "All selected rules are already using PMD defaults."), resetSettings);
  refresh();
  return h("div", {class: "stack"},
    muted("PMD " + state.version + " · " + (state.languages.map(key => languages[key]).join(", ") || "No languages enabled")),
    resetPanel,
    field("Ruleset name", title), field("Description", description), field("Output format", format), filenames,
    deprecated ? h("p", {class: "warning"}, deprecated + " deprecated rules selected. They may be removed in a later PMD release.") : null,
    javaPatterns ? h("p", {class: "warning"}, "Java patterns need a runtime check with the pinned PMD version.") : null,
    errors, ...groups, preview);
}

function renderCompare(ctx) {
  const {state, catalog, comparison, compareRuleset, applyComparison, keepDraft} = ctx;
  const current = h("section", {class: "compare-source"},
    h("div", {}, h("p", {class: "eyebrow"}, "CURRENT DRAFT"),
      h("strong", {}, state.name || "Unnamed ruleset"),
      h("p", {class: "muted"}, "PMD " + state.version + " · " + state.selections.length + " rules")));
  if (!comparison) {
    return h("div", {class: "stack"}, current,
      h("section", {class: "compare-empty"}, h("h2", {}, "Choose a ruleset to compare"),
        muted("Compare a PMD XML ruleset or a RuleStudio configuration JSON file with your current draft. The draft stays unchanged while you review differences."),
        button("Choose ruleset file", compareRuleset, {class: "primary"})));
  }

  const candidate = comparison.state;
  const diff = compareStates(state, candidate, catalog);
  const other = h("section", {class: "compare-source"},
    h("div", {}, h("p", {class: "eyebrow"}, "COMPARE WITH"),
      h("strong", {}, comparison.filename),
      h("p", {class: "muted"}, (candidate.name || "Unnamed ruleset") + " · PMD " + candidate.version + " · " + candidate.selections.length + " rules")),
    button("Choose another file", compareRuleset));
  const summary = h("section", {class: "compare-summary", "aria-label": "Difference summary"},
    h("h2", {}, "Difference summary"),
    h("div", {class: "compare-chips"},
      h("span", {class: "diff-chip added"}, "+ " + diff.added + " rules added"),
      h("span", {class: "diff-chip removed"}, "− " + diff.removed + " rules removed"),
      h("span", {class: "diff-chip changed"}, diff.settings + " settings changed"),
      diff.metadata.length ? h("span", {class: "diff-chip changed"}, diff.metadata.length + " ruleset settings changed") : null));

  const ruleRows = diff.rules.map(change => {
    const label = change.kind === "added" ? "ADDED" : change.kind === "removed" ? "REMOVED" : "SETTING";
    const kind = change.kind === "added" ? "added" : change.kind === "removed" ? "removed" : "changed";
    const before = change.before ? "Selected" + (change.before.priority !== undefined ? " · priority " + change.before.priority : "") : "Not selected";
    const after = change.after ? "Selected" + (change.after.priority !== undefined ? " · priority " + change.after.priority : "") : "Not selected";
    return h("article", {class: "diff-row"},
      h("div", {class: "diff-rule"}, h("strong", {}, languages[change.rule.language] + " · " + change.rule.name),
        h("span", {class: "diff-chip " + kind}, label)),
      h("div", {class: "diff-value"}, h("span", {class: "diff-label"}, "Current draft"), h("span", {}, before)),
      h("div", {class: "diff-value"}, h("span", {class: "diff-label"}, "Comparison file"), h("span", {}, after)),
      change.changes.length ? h("ul", {class: "diff-settings"}, ...change.changes.map(setting =>
        h("li", {}, h("strong", {}, setting.name + ": "), setting.before + " → " + setting.after))) : null);
  });
  const ruleSection = h("section", {class: "stack"}, h("h2", {}, "Rule changes"),
    ruleRows.length ? h("div", {class: "diff-list"}, ...ruleRows) : empty("No rule selections or rule settings differ."));
  const metadataRows = diff.metadata.map(item => h("article", {class: "metadata-row"},
    h("strong", {}, item.name), h("div", {}, h("span", {class: "diff-label"}, "Current draft"), h("span", {}, item.before)),
    h("div", {}, h("span", {class: "diff-label"}, "Comparison file"), h("span", {}, item.after))));
  const metadataSection = diff.metadata.length ? h("section", {class: "stack"}, h("h2", {}, "Other settings"),
    h("div", {class: "diff-list"}, ...metadataRows)) : null;
  const actions = h("div", {class: "compare-actions"},
    button("Keep my draft", keepDraft),
    button("Apply comparison", applyComparison, {class: "primary"}));
  return h("div", {class: "stack"}, h("div", {class: "compare-sources"}, current, other), summary,
    h("p", {class: "muted", role: "status"}, diff.total ? diff.total + " differences found. Review the values before applying the comparison." : "These rulesets match."),
    ruleSection, metadataSection, actions);
}

function xmlPreview(xml, filename) {
  const code = h("code");
  highlightXml(xml, code);
  return h("pre", {class: "xml-preview", tabindex: 0, "aria-label": filename + " XML preview"}, code);
}

function renderExport(ctx) {
  const {state, catalog, confirm} = ctx;
  const errors = validateState(state, catalog);
  const plans = outputPlans(state, catalog);
  if (!errors.length) {
    for (const plan of plans) {
      try { generateXml(state, catalog, plan.language); }
      catch (error) { errors.push(...String(error.message).split("\n").map(line => line.trim()).filter(Boolean)); }
    }
  }
  const options = [
    button("Save configuration JSON", () => download("sf-rulestudio.json", JSON.stringify(state, null, 2) + "\n", "application/json"),
      {disabled: validateState(state, catalog, {allowEmpty: true}).length > 0}),
    button("Reset workspace", async () => {
      if (await confirm("Reset workspace?", "This clears the current draft and all selections.", "Reset workspace")) ctx.reset();
    }),
  ];
  const cards = errors.length ? errors.map(error => h("p", {class: "error"}, error)) : plans.map(plan => {
    const xml = generateXml(state, catalog, plan.language);
    const fallback = h("textarea", {hidden: true, readonly: true, rows: 4, "aria-label": "XML for manual copy"});
    const feedback = h("p", {class: "muted", role: "status", hidden: true});
    return h("section", {class: "stack config-rule"}, h("h2", {}, plan.filename),
      xmlPreview(xml, plan.filename),
      h("div", {class: "button-row"},
        button("Download XML", () => download(plan.filename, xml, "application/xml"), {class: "primary"}),
        button("Copy XML", async () => {
          const copied = await copyXml(xml, fallback);
          feedback.hidden = false;
          feedback.textContent = copied ? "XML copied." : "XML selected. Use your device’s copy command.";
        })), feedback, fallback);
  });
  return h("div", {class: "stack"}, muted("Generated XML is checked against the PMD ruleset 2.0.0 schema before preview and download. Run PMD " + state.version + " to verify your ruleset against source files."),
    ...cards, h("div", {class: "button-row"}, ...options));
}

const renderers = [renderEngine, renderCategories, renderRules, renderConfiguration, renderReview, renderCompare, renderExport];

export function renderStep(ctx) {
  const index = steps.indexOf(ctx.state.step);
  const [label, title, description] = stepInfo[index];
  return [h("header", {class: "view-title"},
    h("p", {class: "step-meta"}, "Step " + (index + 1) + " of " + steps.length + " · " + label),
    h("h1", {id: "step-title", tabindex: -1}, title), h("p", {}, description)), renderers[index](ctx)];
}
