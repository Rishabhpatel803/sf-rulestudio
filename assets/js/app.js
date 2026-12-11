import {languages, loadCatalog, loadManifest, loadPresets} from "./catalog.js";
import {importConfig, importXml, readImport} from "./import.js";
import {fresh, migrate, readState, saveState, steps, validateState} from "./state.js";
import {element as h, renderStep} from "./wizard.js";
import {stepInfo} from "./words.js";

const $ = id => document.getElementById(id);
const versionControl = $("version");
const importButton = $("import-button");
const importInput = $("import-file");
const view = $("view");
const notice = $("notice");
const dialog = $("confirm-dialog");
const nextLabels = ["Choose categories", "Choose rules", "Configure rules", "Review ruleset", "Preview XML"];
const filters = {query: "", Category: "", Priority: "", Tag: "", Selection: ""};
let manifest, presets, catalog, state;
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
  importButton.disabled = busy;
  $("back").disabled = state.step === steps[0];
  $("next").hidden = state.step === "export";
  if (state.step !== "export") $("next").textContent = nextLabels[steps.indexOf(state.step)];
}

function updateSummary() {
  const saved = saveState(state);
  $("save-status").textContent = saved ? "Draft saved in this browser" : "Local storage unavailable";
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
  $("summary").replaceChildren(progress, list, h("p", {class: "muted"}, "Drafts stay in this browser."));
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
    presets: presets[state.version] ?? {},
    update: (repaint = false) => repaint ? render() : updateSummary(),
    reset: () => {
      state = fresh(catalog.version);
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

async function upload(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  busy = true;
  updateControls();
  showNotice("");
  try {
    const input = await readImport(file);
    const target = Object.hasOwn(input, "config") ? await loadCatalog(input.config?.version, manifest) : catalog;
    const next = Object.hasOwn(input, "config") ? importConfig(input.config, target) : importXml(input.xml, target);
    const message = next.selections.length + " rules from " + file.name + " will replace the current draft.";
    if (!await confirm("Import configuration?", message, "Replace draft")) return;
    catalog = target;
    state = next;
    versionControl.value = state.version;
    go("review");
    showNotice("Imported " + next.selections.length + " rules for PMD " + state.version + ".", "success");
  } catch (error) {
    showNotice("Import failed. " + error.message);
  } finally {
    busy = false;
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
    importButton.addEventListener("click", () => importInput.click());
    importInput.addEventListener("change", upload);
    $("back").addEventListener("click", () => go(steps[steps.indexOf(state.step) - 1]));
    $("next").addEventListener("click", () => go(steps[steps.indexOf(state.step) + 1]));
    if (matchMedia("(max-width: 620px)").matches) $("context").open = false;
    route(false);
    if ($("workbench").hidden) updateSummary();
  } catch (error) {
    view.setAttribute("aria-busy", "false");
    view.replaceChildren(h("h1", {}, "Rule catalog unavailable"),
      h("p", {}, error.message), h("button", {type: "button", onclick: () => location.reload()}, "Retry"));
    $("save-status").textContent = "Catalog unavailable";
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
