import {loadManifest, loadCatalog, readApexPolicy} from "../assets/js/catalog.js";
import {importXml} from "../assets/js/import.js";
import {generateXml} from "../assets/js/pmd-xml.js";
import {compareStates} from "../assets/js/compare.js";
import {choose, fresh, storageKey, validateState} from "../assets/js/state.js";

const out = document.getElementById("results");
const frames = document.getElementById("frames");
const original = localStorage.getItem(storageKey);
const logs = [];
function assert(condition, message) {
  if (!condition) throw new Error(message);
  logs.push("PASS " + message);
}
function rejects(callback, test) {
  let failed = false;
  try { callback(); } catch { failed = true; }
  assert(failed, test);
}
async function until(test, message) {
  for (let i = 0; i < 150; i++) {
    const result = test();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error(message);
}

async function run() {
  const manifest = await loadManifest();
  const catalog = await loadCatalog(manifest.defaultVersion, manifest);
  const apex = catalog.byRef.get("category/apex/design.xml/ExcessiveParameterList");
  const vf = catalog.byRef.get("category/visualforce/security.xml/VfCsrf");
  const html = catalog.byRef.get("category/html/bestpractices.xml/AvoidInlineStyles");
  const state = fresh(catalog.version);
  choose(state, [vf, apex, html], true);
  state.name = 'A & "B" <C> Café';
  state.description = "Ampersand & angle < > and Unicode ✓";
  state.selections.find(item => item.id === apex.id).properties.minimum = "9";
  state.selections.find(item => item.id === apex.id).priority = 1;
  state.exclude = ["^generated/.*"];
  state.include = [".*"];
  const baseline = fresh(catalog.version);
  choose(baseline, [vf, apex], true);
  baseline.name = "Team baseline";
  baseline.selections.find(item => item.id === apex.id).properties.minimum = "4";
  baseline.selections.find(item => item.id === apex.id).priority = 2;
  const diff = compareStates(state, baseline, catalog);
  assert(diff.removed === 1 && diff.rules.some(change => change.kind === "removed"),
    "Ruleset comparison reports removed rules");
  assert(diff.rules.find(change => change.rule.id === apex.id)?.changes.some(change =>
    change.name === "minimum" && change.before === "9" && change.after === "4"),
  "Ruleset comparison reports property value changes");
  assert(diff.rules.find(change => change.rule.id === apex.id)?.changes.some(change =>
    change.name === "Priority" && change.before === "1" && change.after === "2") &&
    diff.metadata.some(change => change.name === "Ruleset name"),
  "Ruleset comparison reports priority and metadata changes");
  const xml = generateXml(state, catalog);
  assert(xml === generateXml(state, catalog), "Stable XML output");
  assert(xml.includes("&amp;") && xml.includes("&quot;") && xml.includes("&lt;") && xml.includes("Café"), "Escaped markup and Unicode");
  assert(!generateXml(state, catalog, "apex").includes("category/visualforce/"), "Language-isolated export");
  assert(!generateXml(state, catalog, "visualforce").includes("category/apex/"), "Visualforce export is isolated");
  const htmlXml = generateXml(state, catalog, "html");
  assert(htmlXml.includes(html.ref) && !htmlXml.includes(apex.ref) && !htmlXml.includes(vf.ref), "HTML export is isolated");
  assert(importXml(htmlXml, catalog).languages.join() === "html", "HTML XML round trip");
  const policy = importXml(await readApexPolicy(catalog), catalog);
  const policyIds = new Set(policy.selections.map(item => item.id));
  const apexRules = catalog.rules.filter(rule => rule.language === "apex");
  assert(policyIds.size === apexRules.length && apexRules.every(rule => policyIds.has(rule.id)),
    "The versioned Apex file loads every Apex rule");
  assert(policy.selections.every(item => Number.isInteger(item.priority)) &&
    policy.selections.reduce((count, item) => count + Object.keys(item.properties).length, 0) === 14,
  "The versioned Apex file preserves priorities and the 14 property overrides");
  assert(generateXml(importXml(xml, catalog), catalog) === xml, "XML round trip preserves all supported values");
  const runtime = document.createElement("pre");
  runtime.id = "runtime-xml";
  runtime.textContent = xml;
  runtime.hidden = true;
  document.body.append(runtime);
  rejects(() => importXml("<!DOCTYPE ruleset>" + xml, catalog), "DTD rejected");
  rejects(() => importXml(xml.replace("ExcessiveParameterList", "UnknownRule"), catalog), "Unresolved references rejected");
  rejects(() => importXml(xml.replace('ref="category/apex', 'class="Example" ref="category/apex'), catalog), "Executable classes rejected");
  rejects(() => importXml(xml.replace("</ruleset>", '<rule ref="' + apex.ref + '"/></ruleset>'), catalog), "Duplicate import rejected");
  const grouped = xml.replace(/<rule ref="category\/apex[\s\S]*?<\/rule>/, '<rule ref="category/visualforce/security.xml"><exclude name="VfCsrf"/></rule>');
  assert(importXml(grouped, catalog).selections.length === 4, "Category refs expand and honor exclusions");
  state.selections.find(item => item.id === apex.id).properties.minimum = "0";
  assert(validateState(state, catalog).length > 0, "Runtime positive bound blocks export");
  rejects(() => generateXml(state, catalog), "Invalid override blocks XML generation");
  rejects(() => generateXml(fresh(catalog.version), catalog), "Empty ruleset blocked");

  localStorage.removeItem(storageKey);
  const frame = document.createElement("iframe");
  frame.title = "Wizard responsive smoke test";
  frame.style.cssText = "border:0;width:1440px;height:800px";
  frame.src = "../";
  frames.append(frame);
  const doc = () => frame.contentDocument;
  const waitTitle = name => until(() => doc().querySelector("#step-title")?.textContent === name, "Missing step " + name);
  const next = () => doc().getElementById("next").click();
  const noOverflow = () => doc().documentElement.scrollWidth <= frame.contentWindow.innerWidth;
  const widths = [2560, 1920, 1440, 1100, 1024, 768, 620, 375, 320];
  function fitsWorkspace(selectors, screen) {
    for (const width of widths) {
      frame.style.width = width + "px";
      const workspace = doc().getElementById("workspace").getBoundingClientRect();
      const inside = selectors.every(selector => {
        const bounds = doc().querySelector(selector).getBoundingClientRect();
        return bounds.left >= workspace.left && bounds.right <= workspace.right;
      });
      assert(noOverflow() && inside, screen + " stays inside the workspace at " + width + " px");
    }
  }
  const landing = await until(() => doc().getElementById("open-builder"), "Missing landing page");
  assert(!doc().getElementById("landing").hidden && doc().getElementById("workbench").hidden, "Homepage opens on the landing page");
  assert(doc().querySelector(".footer").textContent.trim() === "SF RuleStudio", "Footer shows the project name");
  assert(!doc().getElementById("landing").querySelector("img, picture"), "Homepage has no photograph");
  const example = doc().querySelector(".homepage-example code");
  const sample = importXml(example.textContent, catalog);
  assert(sample.selections[0].id === apex.id && sample.selections[0].properties.minimum === "4",
    "Homepage shows valid example PMD XML");
  for (const width of widths) {
    frame.style.width = width + "px";
    assert(noOverflow(), "Landing fits " + width + " px");
  }
  for (const [width, height] of [[2560, 1440], [1920, 948], [1536, 714], [768, 600], [375, 667], [320, 568]]) {
    frame.style.width = width + "px";
    frame.style.height = height + "px";
    const bounds = landing.getBoundingClientRect();
    assert(bounds.height >= 44 && bounds.top >= 0 && bounds.bottom <= frame.contentWindow.innerHeight,
      "Generate PMD XML is visible without scrolling at " + width + " × " + height);
    const overview = doc().querySelector(".homepage-overview").getBoundingClientRect();
    const guide = doc().querySelector(".homepage-guide").getBoundingClientRect();
    const runPanel = doc().querySelector(".homepage-run").getBoundingClientRect();
    const footer = doc().querySelector(".footer").getBoundingClientRect();
    const viewportWidth = doc().documentElement.clientWidth;
    assert(overview.left <= 48 && viewportWidth - overview.right <= 48 &&
      guide.left <= 48 && viewportWidth - guide.right <= 48,
    "Homepage content uses the available width at " + width + " px");
    assert(footer.top >= runPanel.bottom && footer.top - runPanel.bottom <= 40,
      "Footer follows the homepage content at " + width + " × " + height);
  }
  frame.style.height = "800px";
  landing.click();
  await waitTitle("Choose your analysis engines");
  assert(doc().querySelector('#ruleset-file[accept*=".xml"]') &&
    [...doc().querySelectorAll("button")].some(node => node.textContent === "Import PMD XML"), "Builder offers PMD XML import");
  assert([...doc().querySelectorAll(".choice strong")].map(node => node.textContent).join(", ") ===
    "Apex PMD, Visualforce PMD, HTML PMD", "Engine step shows exactly the three PMD engines");
  for (const width of widths) {
    frame.style.width = width + "px";
    assert(frame.contentWindow.innerWidth === width && noOverflow(), "Engine fits " + width + " px");
  }
  next();
  await waitTitle("Select rule categories");
  assert(doc().activeElement.id === "step-title", "Step navigation focuses the heading");
  doc().querySelector(".categories input").click();
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.length > 0, "Selecting a category selects individual rules");
  doc().querySelector(".categories input").click();
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.length === 0, "Clearing a category clears its rules");
  next();
  await waitTitle("Choose individual rules");
  fitsWorkspace([".rules", ".rule-top", "input[type=search]"], "Rules");
  const row = [...doc().querySelectorAll(".rules article")].find(entry => entry.querySelector("code").textContent === apex.name);
  row.querySelector("input").click();
  const vfRow = [...doc().querySelectorAll(".rules article")].find(entry => entry.querySelector("code").textContent === vf.name);
  vfRow.querySelector("input").click();
  assert(noOverflow(), "Long rule rows fit 320 px");
  next();
  await waitTitle("Configure selected rules");
  const number = doc().querySelector("input[type=number]");
  number.value = "7";
  number.dispatchEvent(new frame.contentWindow.Event("input"));
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.some(item => item.properties.minimum === "7"), "Property override is persisted");
  next();
  await waitTitle("Review your ruleset");
  const reviewPreview = [...doc().querySelectorAll("details")].find(detail => detail.querySelector("summary")?.textContent === "Preview XML");
  reviewPreview.open = true;
  assert(await until(() => reviewPreview.querySelector(".xml-preview")?.textContent.includes('value="7"'), "No review preview"), "Review can preview the configured XML");
  fitsWorkspace([".config-rule", ".xml-preview"], "Review preview");
  const reviewXml = reviewPreview.querySelector(".xml-preview");
  assert(reviewXml.scrollWidth > reviewXml.clientWidth && noOverflow(), "Long XML lines scroll inside the preview");
  next();
  await waitTitle("Compare rulesets");
  assert(doc().querySelector(".compare-empty")?.textContent.includes("Choose a ruleset to compare"),
    "Compare step keeps the draft and prompts for a comparison file");
  next();
  await waitTitle("Export your ruleset");
  assert(doc().querySelector(".xml-preview").textContent.includes('value="7"'), "Wizard exports the configured override");
  assert(noOverflow(), "XML preview scrolls inside the 320 px workspace");
  fitsWorkspace([".xml-preview", ".config-rule"], "Export preview");
  frame.contentWindow.location.reload();
  await new Promise(resolve => frame.addEventListener("load", resolve, {once: true}));
  await waitTitle("Export your ruleset");
  assert(doc().querySelector(".xml-preview").textContent.includes('value="7"'), "State and hash persist on reload");

  const findButton = label => [...doc().querySelectorAll("button")].find(button => button.textContent === label);
  const downloads = new Map();
  doc().addEventListener("click", event => {
    const link = event.target.closest("a[download]");
    if (!link) return;
    event.preventDefault();
    downloads.set(link.download, fetch(link.href).then(response => response.text()));
  });
  findButton("Download XML").click();
  findButton("Save configuration JSON").click();
  assert((await downloads.get("salesforce-ruleset.xml"))?.includes('value="7"'), "Download delivers the XML Blob");
  assert(JSON.parse(await downloads.get("sf-rulestudio.json")).version === catalog.version, "Save delivers the versioned JSON Blob");
  Object.defineProperty(frame.contentWindow.navigator, "clipboard", {
    value: {writeText: () => Promise.reject(new Error("Clipboard blocked for this test"))},
  });
  findButton("Copy XML").click();
  assert(await until(() => doc().querySelector('textarea[aria-label="XML for manual copy"]:not([hidden])')?.value.includes('value="7"'),
    "No copy fallback"), "Clipboard fallback exposes the XML for manual copy");

  doc().querySelector('#steps a[href="#engine"]').click();
  await waitTitle("Choose your analysis engines");
  findButton("Apply Apex ruleset").click();
  await until(() => doc().querySelector("dialog[open]"), "Missing Apex preset confirmation");
  doc().querySelector('dialog button[value="accept"]').click();
  await until(() => doc().getElementById("notice").textContent.startsWith("Applied the Apex ruleset"), "Apex preset did not apply");
  doc().querySelector('#steps a[href="#configure"]').click();
  await waitTitle("Configure selected rules");
  const rule = [...doc().querySelectorAll("details.config-rule")].find(entry => entry.querySelector("code")?.textContent === "ExcessivePublicCount");
  const field = rule.querySelector("input[type=number]");
  assert(field.value === "25" && rule.querySelector("select").value === "3" &&
    doc().getElementById(field.id + "-hint").textContent.includes("PMD default"), "Apex policy values are editable with property help");
  field.value = "26";
  field.dispatchEvent(new frame.contentWindow.Event("input"));
  const priority = rule.querySelector("select");
  priority.value = "2";
  priority.dispatchEvent(new frame.contentWindow.Event("change"));
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.some(item => item.id.endsWith("/ExcessivePublicCount") &&
    item.properties.minimum === "26" && item.priority === 2), "Editing a supplied priority and property updates the draft");

  doc().querySelector('#steps a[href="#review"]').click();
  await waitTitle("Review your ruleset");
  const beforeReset = JSON.parse(localStorage.getItem(storageKey));
  findButton("Reset all rule settings to PMD defaults").click();
  await until(() => doc().querySelector("dialog[open]"), "Missing rule settings reset confirmation");
  doc().querySelector('dialog button[value="cancel"]').click();
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.some(item => item.priority !== undefined || Object.keys(item.properties).length),
    "Cancel keeps customized rule settings");
  findButton("Reset all rule settings to PMD defaults").click();
  await until(() => doc().querySelector("dialog[open]"), "Missing rule settings reset confirmation");
  doc().querySelector('dialog button[value="accept"]').click();
  await until(() => findButton("Reset all rule settings to PMD defaults").disabled, "Rule settings reset did not render");
  const afterReset = JSON.parse(localStorage.getItem(storageKey));
  assert(afterReset.selections.length === beforeReset.selections.length &&
    afterReset.selections.every(item => item.priority === undefined && Object.keys(item.properties).length === 0) &&
    afterReset.name === beforeReset.name && afterReset.description === beforeReset.description,
  "Resetting rule settings preserves selections and ruleset details");
  doc().querySelector('#steps a[href="#compare"]').click();
  await waitTitle("Compare rulesets");
  const comparison = JSON.parse(localStorage.getItem(storageKey));
  choose(comparison, [html], true);
  comparison.name = "Team baseline";
  const fileTransfer = new frame.contentWindow.DataTransfer();
  fileTransfer.items.add(new frame.contentWindow.File([JSON.stringify(comparison)], "team-baseline.json", {type: "application/json"}));
  const compareInput = doc().getElementById("compare-file");
  compareInput.files = fileTransfer.files;
  compareInput.dispatchEvent(new frame.contentWindow.Event("change"));
  await until(() => doc().querySelector(".diff-chip.added")?.textContent.includes("rules added"), "JSON comparison did not load");
  assert(doc().querySelector(".compare-sources")?.textContent.includes("team-baseline.json") &&
    doc().querySelector(".diff-chip.added")?.textContent.startsWith("+ 1"), "Compare step loads and summarizes a JSON ruleset");
  findButton("Apply comparison").click();
  await until(() => doc().querySelector("dialog[open]"), "Missing comparison confirmation");
  doc().querySelector('dialog button[value="accept"]').click();
  await waitTitle("Review your ruleset");
  assert(JSON.parse(localStorage.getItem(storageKey)).selections.some(item => item.id === html.id),
    "Confirmed comparison replaces the draft with the selected JSON ruleset");
}

try {
  await run();
  out.dataset.result = "pass";
} catch (error) {
  logs.push("FAIL " + error.message);
  out.dataset.result = "fail";
} finally {
  frames.replaceChildren();
  out.textContent = logs.join("\n");
  if (original === null) localStorage.removeItem(storageKey);
  else localStorage.setItem(storageKey, original);
}
