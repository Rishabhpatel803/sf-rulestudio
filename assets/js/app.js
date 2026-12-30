import {languages, loadCatalog, loadManifest, loadPresets} from "./catalog.js";
import {fresh, migrate, readState, saveState, steps, validateState} from "./state.js";
import {element as h, renderStep} from "./wizard.js";
import {stepInfo} from "./words.js";
import {importXml} from "./import.js";

const $ = id => document.getElementById(id);
const versionControl = $("version");
const view = $("view");
const notice = $("notice");
const dialog = $("confirm-dialog");
const nextLabels = ["Choose categories", "Choose rules", "Configure rules", "Review ruleset", "Compare rulesets", "Preview XML"];
const filters = {query: "", Category: "", Priority: "", Tag: "", Selection: ""};
let manifest, presets, catalog, state, comparison = null;
let busy = false;

function status(message) {
  $("status").textContent = message;
}

function showNotice(message, kind = "error") {
  notice.className = "notice " + kind;
  notice.textContent = message;
  notice.hidden = !message;
}

function confirm(title, message, action) {
  $("confirm-title").textContent = title;
  $("confirm-message").textContent = message;
  $("confirm-action").textContent = action;
  return new Promise(resolve => {
    const listeners = new AbortController();
    const options = {signal: listeners.signal};
    function finish(accepted) {
      listeners.abort();
      if (dialog.open) dialog.close(accepted ? "accept" : "cancel");
      resolve(accepted);
    }
    dialog.addEventListener("click", event => {
      const actionButton = event.target.closest("button");
      if (actionButton) finish(actionButton.value === "accept");
    }, options);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      finish(false);
    }, options);
    dialog.addEventListener("close", () => {
      if (!dialog.open) finish(false);
    }, options);
    dialog.showModal();
  });
}

function updateControls() {
  versionControl.disabled = busy;
  $("back").disabled = state.step === steps[0];
  $("next").hidden = state.step === "export";
  if (state.step !== "export") $("next").textContent = nextLabels[steps.indexOf(state.step)];
}

function updateSummary() {
  saveState(state);
  const counts = [
    ["PMD version", state.version],
    ["Languages", state.languages.map(id => languages[id]).join(", ") || "None"],
    ["Selected rules", String(state.selections.length)],
    ["Overrides", String(state.selections.reduce((sum, item) => sum + Object.keys(item.properties).length + Number(item.priority !== undefined), 0))],
  ];
  const progress = h("progress", {max: steps.length, "aria-label": "Wizard progress"});
  progress.value = steps.indexOf(state.step) + 1;
  const list = h("dl", {class: "summary-grid"}, ...counts.map(([label, value]) =>
    h("div", {}, h("dt", {}, label), h("dd", {}, value))));
  $("summary").replaceChildren(progress, list, h("p", {class: "muted"}, "Drafts are saved in this browser for up to one week."));
  $("context").querySelector("summary").textContent = "Ruleset summary · " + state.selections.length + " selected";
  $("selection-count").textContent = state.selections.length + " selected";
  updateControls();
}

function showPage(landing, focus = false) {
  $("landing").hidden = !landing;
  $("workbench").hidden = landing;
  $("builder-tools").hidden = landing;
  $("skip-link").href = landing ? "#landing" : "#workspace";
  if (landing && focus) $("landing-title").focus();
}

function go(step, {focus = true} = {}) {
  state.step = step;
  const hash = "#" + step;
  if (location.hash !== hash) history.pushState(null, "", hash);
  showPage(false);
  render(focus);
}

function render(focus = false) {
  const activeLink = document.activeElement?.getAttribute("href");
  $("steps").replaceChildren(...steps.map((step, i) =>
    h("li", {}, h("a", {href: "#" + step, "aria-current": step === state.step ? "step" : undefined,
      onclick: event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(step);
      }}, h("span", {class: "step-number", "aria-hidden": "true"}, String(i + 1)), stepInfo[i][0]))));
  const ctx = {
    state, catalog, filters, confirm, status, render, showNotice,
    comparison,
    importRuleset: () => $("ruleset-file").click(),
    compareRuleset: () => $("compare-file").click(),
    applyComparison: async () => {
      if (!comparison || !await confirm("Apply comparison ruleset?",
        "This replaces the current draft with " + comparison.filename + ", including its rule selections and settings.", "Apply comparison")) return;
      state = JSON.parse(JSON.stringify(comparison.state));
      comparison = null;
      go("review");
      showNotice("Applied the comparison ruleset. Review it before exporting.", "success");
      status("Comparison ruleset applied.");
    },
    keepDraft: () => {
      comparison = null;
      go("review");
      status("Kept the current draft.");
    },
    presets: presets[state.version] ?? {},
    update: (repaint = false) => repaint ? render() : updateSummary(),
    reset: () => {
      state = fresh(catalog.version);
      comparison = null;
      Object.assign(filters, {query: "", Category: "", Priority: "", Tag: "", Selection: ""});
      showNotice("");
      go("engine");
      status("Workspace reset.");
    },
  };
  view.replaceChildren(...renderStep(ctx));
  view.setAttribute("aria-busy", "false");
  $("actions").hidden = false;
  if (focus) $("step-title").focus();
  else if (activeLink && document.activeElement === document.body) {
    [...$("steps").querySelectorAll("a")].find(link => link.getAttribute("href") === activeLink)?.focus();
  }
  updateSummary();
}

async function compareFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  showNotice("");
  try {
    if (file.size > 1024 * 1024) throw new Error("The comparison file exceeds the 1 MB size limit.");
    const text = await file.text();
    let candidate;
    if (file.name.toLowerCase().endsWith(".json") || text.trimStart().startsWith("{")) {
      try { candidate = JSON.parse(text); }
      catch { throw new Error("The configuration JSON is not valid."); }
      if (candidate?.version !== catalog.version) {
        throw new Error("The comparison file uses PMD " + String(candidate?.version ?? "unknown") + ". Select PMD " + catalog.version + " or use a matching ruleset.");
      }
      const errors = validateState(candidate, catalog, {allowEmpty: true});
      if (errors.length) throw new Error("The configuration JSON is invalid: " + errors.join(" "));
    } else {
      candidate = importXml(text, catalog);
    }
    comparison = {filename: file.name, state: candidate};
    showNotice("Loaded " + file.name + ". Review the differences before applying it.", "success");
    status("Comparison ruleset loaded.");
    if (state.step !== "compare") go("compare");
    else render();
  } catch (error) {
    showNotice(error.message || "The ruleset could not be compared.");
  }
}

async function importFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  showNotice("");
  try {
    if (file.size > 1024 * 1024) throw new Error("The ruleset XML exceeds the 1 MB size limit.");
    const imported = importXml(await file.text(), catalog);
    if (state.selections.length && !await confirm("Replace current ruleset?",
      "Importing " + file.name + " replaces the current draft, including its rules and settings.", "Import ruleset")) return;
    state = imported;
    Object.assign(filters, {query: "", Category: "", Priority: "", Tag: "", Selection: ""});
    go("review");
    showNotice("Imported " + file.name + " for PMD " + catalog.version + ". Review the rules and settings before exporting.", "success");
    status("PMD ruleset imported.");
  } catch (error) {
    showNotice(error.message || "The PMD ruleset could not be imported.");
  }
}

async function changeVersion(event) {
  const requested = event.target.value;
  busy = true;
  updateControls();
  showNotice("");
  try {
    const target = await loadCatalog(requested, manifest);
    const {next, losses} = migrate(state, catalog, target);
    if (losses.length && !await confirm("Review PMD version change",
      losses.join("\n") + "\nOnly choices supported by PMD " + requested + " carry over.", "Change version")) return;
    state = next;
    catalog = target;
    comparison = null;
    go(losses.length ? "review" : state.step);
    if (losses.length) showNotice(losses.join(" "), "warning");
  } catch (error) {
    showNotice(error.message);
  } finally {
    busy = false;
    versionControl.value = state.version;
    updateControls();
  }
}

function route(focus = true) {
  const page = location.hash.slice(1);
  if (!page || page === "home") {
    if ($("landing").hidden) showPage(true, focus);
  } else if (steps.includes(page)) {
    if (state && (page !== state.step || $("workbench").hidden || !view.querySelector("#step-title"))) go(page, {focus});
    else if (!state) showPage(false);
  }
}

async function initialize() {
  route(false);
  try {
    [manifest, presets] = await Promise.all([loadManifest(), loadPresets()]);
    const restored = readState();
    const requested = manifest.pmd.includes(restored?.version) ? restored.version : manifest.defaultVersion;
    catalog = await loadCatalog(requested, manifest);
    state = restored && !validateState(restored, catalog, {draft: true}).length ? restored : fresh(catalog.version);
    if (restored && restored !== state) showNotice("The saved draft could not be restored for this PMD version.", "warning");
    versionControl.replaceChildren(...manifest.pmd.map(version => h("option", {}, version)));
    versionControl.value = state.version;
    versionControl.addEventListener("change", changeVersion);
    $("ruleset-file").addEventListener("change", importFile);
    $("compare-file").addEventListener("change", compareFile);
    $("back").addEventListener("click", () => go(steps[steps.indexOf(state.step) - 1]));
    $("next").addEventListener("click", () => go(steps[steps.indexOf(state.step) + 1]));
    if (matchMedia("(max-width: 620px)").matches) $("context").open = false;
    route(false);
    if ($("workbench").hidden) updateSummary();
  } catch (error) {
    view.setAttribute("aria-busy", "false");
    view.replaceChildren(h("h1", {}, "Rule catalog unavailable"),
      h("p", {}, error.message), h("button", {type: "button", onclick: () => location.reload()}, "Retry"));
  }
}

window.addEventListener("hashchange", () => route());
window.addEventListener("popstate", () => route());
$("open-builder").addEventListener("click", event => {
  if (!state || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(state.step);
});
initialize();
