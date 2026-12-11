import {loadManifest, loadCatalog} from "../assets/js/catalog.js";
import {importConfig, importXml} from "../assets/js/import.js";
import {generateXml} from "../assets/js/pmd-xml.js";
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
  const state = fresh(catalog.version);
  choose(state, [vf, apex], true);
  state.name = 'A & "B" <C> Café';
  state.description = "Ampersand & angle < > and Unicode ✓";
  state.selections.find(item => item.id === apex.id).properties.minimum = "9";
  state.selections.find(item => item.id === apex.id).priority = 1;
  state.exclude = ["^generated/.*"];
  state.include = [".*"];
  const xml = generateXml(state, catalog);
  assert(xml === generateXml(state, catalog), "Stable XML output");
  assert(xml.includes("&amp;") && xml.includes("&quot;") && xml.includes("&lt;") && xml.includes("Café"), "Escaped markup and Unicode");
  assert(!generateXml(state, catalog, "apex").includes("category/visualforce/"), "Language-isolated export");
  assert(!generateXml(state, catalog, "visualforce").includes("category/apex/"), "Visualforce export is isolated");
  assert(generateXml(importXml(xml, catalog), catalog) === xml, "XML round trip preserves all supported values");
  const runtime = document.createElement("pre");
  runtime.id = "runtime-xml";
  runtime.textContent = xml;
  runtime.hidden = true;
  document.body.append(runtime);
  assert(generateXml(importConfig(JSON.parse(JSON.stringify(state)), catalog), catalog) === xml, "JSON round trip");
  rejects(() => importXml("<!DOCTYPE ruleset>" + xml, catalog), "DTD rejected");
  rejects(() => importXml(xml.replace("ExcessiveParameterList", "UnknownRule"), catalog), "Unresolved references rejected");
  rejects(() => importXml(xml.replace('ref="category/apex', 'class="Example" ref="category/apex'), catalog), "Executable classes rejected");
  rejects(() => importXml(xml.replace("</ruleset>", '<rule ref="' + apex.ref + '"/></ruleset>'), catalog), "Duplicate import rejected");
  const grouped = xml.replace(/<rule ref="category\/apex[\s\S]*?<\/rule>/, '<rule ref="category/visualforce/security.xml"><exclude name="VfCsrf"/></rule>');
  assert(importXml(grouped, catalog).selections.length === 3, "Category refs expand and honor exclusions");
  state.selections.find(item => item.id === apex.id).properties.minimum = "0";
  assert(validateState(state, catalog).length > 0, "Runtime positive bound blocks export");
  rejects(() => generateXml(state, catalog), "Invalid override blocks XML generation");
  rejects(() => generateXml(fresh(catalog.version), catalog), "Empty ruleset blocked");

  localStorage.removeItem(storageKey);
  const frame = document.createElement("iframe");
  frame.title = "Wizard responsive smoke test";
  frame.style.cssText = "border:0;width:1440px;height:800px";
  frame.src = "../#engine";
  frames.append(frame);
  const doc = () => frame.contentDocument;
  const waitTitle = name => until(() => doc().querySelector("#step-title")?.textContent === name, "Missing step " + name);
  const next = () => doc().getElementById("next").click();
  const noOverflow = () => doc().documentElement.scrollWidth <= frame.contentWindow.innerWidth;
  await waitTitle("Choose your analysis engines");
  for (const width of [1440, 768, 375, 320]) {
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
  next();
  await waitTitle("Export your ruleset");
  assert(doc().querySelector(".xml-preview").textContent.includes('value="7"'), "Wizard exports the configured override");
  assert(noOverflow(), "XML preview scrolls inside the 320 px workspace");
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

  function upload(content) {
    const win = frame.contentWindow;
    const transfer = new win.DataTransfer();
    transfer.items.add(new win.File([content], "ruleset.xml", {type: "application/xml"}));
    const input = doc().getElementById("import-file");
    input.files = transfer.files;
    input.dispatchEvent(new win.Event("change"));
  }
  upload(xml);
  await until(() => doc().querySelector("dialog[open]"), "No import confirmation");
  doc().querySelector('dialog button[value="accept"]').click();
  await waitTitle("Review your ruleset");
  assert(doc().getElementById("ruleset-name").value === state.name, "File import replaces the draft after confirmation");
  upload("<!DOCTYPE ruleset>" + xml);
  assert(await until(() => doc().getElementById("notice").textContent.includes("Import failed"), "No import error"), "Rejected file import shows an error");
  assert(doc().getElementById("ruleset-name").value === state.name, "Rejected import preserves the draft");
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
