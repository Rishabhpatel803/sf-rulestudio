# Implementation instructions — SF RuleStudio

## 1. Objective
Build a responsive, metadata-driven, click-to-configure website for Salesforce release managers, admins, developers and architects. Generate valid PMD ruleset XML without requiring XML knowledge. Support import, editing, validation, preview and export. Do not claim that static analysis guarantees security or deployment success.

## 2. Engine scope and compatibility
- Apex PMD: support the categories and rules actually present in the pinned PMD distribution.
- Visualforce PMD: load its own supported categories and rules from the same distribution.
- HTML PMD: load its own supported categories and rules from the same distribution.
- Salesforce Graph Engine (SFGE): separate adapter for Salesforce Code Analyzer configuration; do not serialize SFGE rules as PMD XML. Verify supported configuration against the pinned Code Analyzer version before enabling export.
- The requested term SFMD is ambiguous. Do not silently equate it with SFGE; confirm its intended meaning before implementing an additional engine. SFGE is a proposed option only.
- Support a version selector. Never mix rule references or properties from incompatible versions. Pin exact versions in a manifest and lockfile; do not label an unverified version latest.

## 3. Technology and repository
Mandatory stack: semantic HTML5, handwritten CSS3 and vanilla JavaScript (native ES modules). Use browser APIs: DOMParser, XMLSerializer, DOM events, Fetch, Blob and localStorage. No React, TypeScript, Vite, Tailwind, component libraries, Node.js, npm, bundlers or transpilers. Optional maintenance scripts use Python 3 standard library only; PMD CLI/Java is permitted for offline verification, never as a website dependency. The site must work directly from GitHub Pages with no build step, backend, database or login.

```text
sf-rulestudio/
  index.html                 # actual published entry point
  .nojekyll
  instructions.md
  README.md
  assets/
    css/base.css
    css/layout.css
    css/components.css
    js/app.js
    js/catalog.js
    js/state.js
    js/wizard.js
    js/properties.js
    js/pmd-xml.js
    js/import.js
    js/export.js
  repository/
    manifest.json
    pmd/<version>/
      apex/apexpmdruleset.xml
      html/htmlruleset.xml
      visualforce/vfruleset.xml
      upstream/category/
      catalog.json
    sfge/<version>/catalog.json
  scripts/build_catalog.py
  scripts/validate_catalog.py
  tests/index.html
  tests/test_catalog.py
  .github/workflows/ci.yml
```

Use relative URLs throughout. Commit all browser-ready files and catalogs. Do not create a second generated website or docs publishing folder.

The repository is the source of truth. Retain upstream category XML files, license notices, source URLs, version and checksums. Generate master ruleset.xml files containing explicit references to every supported rule for each language. A master file is a catalog input, not a recommended production policy. Never modify upstream files in place. Keep generated catalogs reproducible. Resolve rule references against the pinned distribution, not arbitrary network URLs.

## 4. Catalog ingestion and data model
Build a script that parses the upstream XML, resolves rule references and normalizes metadata. Extract rule name, category, description, message, priority, examples, external documentation, deprecation status, language, version and property definitions. Some properties and defaults may be defined in Java implementations rather than XML; use PMD's runtime descriptors or verified version-specific metadata to enrich the catalog. Mark unknown properties unavailable rather than guessing. Reject duplicate identifiers and unresolved references.

Use plain JavaScript objects with documented JSDoc shapes and runtime validation. Example catalog entry (illustrative only):

```json
{
  "id": "pmd:apex:VERSION:category/apex/security.xml/ApexCRUDViolation",
  "engine": "pmd",
  "language": "apex",
  "version": "VERSION",
  "category": "security",
  "name": "ApexCRUDViolation",
  "ref": "category/apex/security.xml/ApexCRUDViolation",
  "description": "Load verified upstream description",
  "priority": 3,
  "properties": [],
  "examples": [],
  "deprecated": false
}
```

Property descriptors contain name, type (string, integer, number, boolean, regex, enum or list), description, verified defaultValue, optional min/max/options and serialization (attribute or text). The example priority and empty properties are placeholders, not authoritative metadata.

Use stable IDs derived from engine, language, version and rule reference. Store selections separately from immutable catalog metadata. Store only explicit property overrides; preserve upstream defaults when no override exists.

## 5. Wizard requirements
### Step 1 — Engine and version
Display engine cards with descriptions, output format and compatibility. Allow Apex and Visualforce to be selected together for PMD export. Keep non-PMD output separate. Disable unavailable adapters with a clear explanation.

### Step 2 — Categories
Display dynamic category cards with rule counts, selected counts, search and select-all/clear controls. Apex examples include Best Practices, Code Style, Design, Documentation, Error Prone, Performance and Security; show only categories supported by the selected version. Naming conventions, API naming and length/complexity are searchable tags or subgroups, not invented official categories. API-name validation for Salesforce metadata may require a separate custom analyzer rather than a built-in Apex rule.

### Step 3 — Individual rules
Display checkbox, rule name, description, priority, configurable-property count, deprecated indicator, examples and documentation link. Support filtering by category, priority, tags and selected status. Category selection should expand to explicit rule selections for deterministic exports. Show why deprecated rules are discouraged; allow them only if supported by the selected version.

### Step 4 — Configure rules
Generate controls from property metadata: numeric inputs with bounds, toggles, text/regex inputs, enum dropdowns and lists. Provide default values, reset-to-default, inline validation and per-rule priority override. PMD priorities are 1 (highest) through 5 (lowest). Never invent generic properties such as maxLength on rules that do not expose them. Examples of configurable concerns: class/method naming patterns, parameter counts and complexity thresholds, where supported. Validate Java regex semantics with the actual PMD runtime when possible; browser regex is not authoritative.

### Step 5 — Review
Show selected engines, version, rules by category, overrides, priority changes, warnings and output filenames. Allow editing previous steps without losing selections. Block export for invalid properties, missing references, duplicate IDs or empty rulesets. Warn when a version migration removes rules; require review before dropping them.

### Step 6 — Export
Provide syntax-highlighted XML preview, copy, download, reset and save configuration JSON. Allow combined PMD XML or separate Apex and Visualforce XML. Provide SFGE configuration only through its verified adapter. Optionally export a ZIP containing configuration files and a README with version-specific execution instructions. No automatic deployment.

## 6. XML generation contract
Use native document.implementation.createDocument, createElementNS, setAttribute, textContent and XMLSerializer; do not concatenate untrusted XML strings. Escape text and attributes; reject illegal XML characters. Emit UTF-8, stable ordering and the PMD ruleset namespace. Include name, description and explicit rule references. Add priority and properties only when overridden. Serialize complex properties according to their actual descriptor. Support optional PMD include/exclude file patterns with validation. Never emit custom executable rule classes from arbitrary user input.

Illustrative PMD output (verify against the pinned distribution):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<ruleset name="Salesforce Release Quality"
  xmlns="http://pmd.sourceforge.net/ruleset/2.0.0"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://pmd.sourceforge.net/ruleset/2.0.0 https://pmd.sourceforge.io/ruleset_2_0_0.xsd">
  <description>Salesforce release quality checks.</description>
  <rule ref="category/apex/security.xml/ApexCRUDViolation">
    <priority>1</priority>
  </rule>
  <rule ref="category/apex/design.xml/ExcessiveParameterList"/>
</ruleset>
```

Validate XML well-formedness, local XSD where applicable, reference existence, property names/types and engine compatibility. In CI load generated XML using the pinned PMD executable and run it against sample Apex/Visualforce files. Distinguish validation errors from detected violations. Do not display runtime-validated status unless that check actually ran.

## 7. Import and persistence
Support local XML and configuration JSON uploads. Parse XML with DTDs, external entities and network resolution disabled. Enforce file size and nesting limits. Resolve known references and category exclusions; preserve or explicitly report unsupported constructs. Never silently discard imported rules. Warn before replacing current selections. Save versioned wizard state locally with a reset option; do not upload source code or credentials. Provide export/import round-trip tests.

## 8. Design direction and installed skills (mandatory)
Before implementation, inspect the coding environment's installed skills and read the relevant frontend design, UI/UX, accessibility and browser-testing skill instructions in full. Follow their design guidelines and document which skills were actually used in README. Do not invent skill names or claim unavailable skills were used. If a skill requires a prohibited framework, apply its design principles without adopting that framework; report any conflict. If no relevant skill exists, follow the design specification below. No skill may override the mandatory native-web stack.

### Visual identity
Design a distinctive, restrained developer utility, not a generic AI-generated SaaS landing page. Use an editorial technical-workbench aesthetic: warm off-white canvas (#F7F7F3), white work surfaces, ink (#18232D), muted slate text (#53616D), fine borders (#D8DEE2), deep teal accent (#006B65). Reserve red for errors and amber for warnings. Verify contrast rather than assuming the palette passes. Use system sans-serif for UI and system monospace for identifiers/XML. Establish a compact 4/8px spacing rhythm, 6px control radii, crisp dividers and minimal shadows. Use handwritten CSS custom properties and native SVG icons only when meaningful. No gradients, glassmorphism, neon, decorative blobs, oversized hero headings, gratuitous badges, emoji icons, generic card grids or marketing filler. Do not imitate Salesforce branding or imply affiliation.

### Layout and interaction
- Open directly into the working configurator. Compact masthead with SF RuleStudio wordmark, version control, import and repository link (only if known).
- Desktop: narrow left step navigation, flexible central workspace, right contextual configuration panel. Prefer a dense, readable rule table/list over repetitive cards. Use a restrained progress indicator and persistent selection count.
- Rule rows: native checkbox, monospace rule identifier, short description, priority and property count. Expand details or use the inspector without losing scroll position. Keep official categories distinct from tags such as naming and length.
- Configuration panel: property label, description, current/default value, reset control and inline error. Review screen uses grouped summaries and a readable XML preview. Primary action changes with the step; secondary actions remain visually quiet.
- Mobile: single-column flow, collapsible category navigation and inspector, sticky bottom Back/Next actions without obscuring content. Support 320px width, tablet and desktop. No page-level horizontal overflow; XML preview may scroll internally.
- Use native form controls, fieldset/legend, semantic landmarks, accessible names, visible focus, keyboard navigation, live status messages and reduced-motion support. Target WCAG 2.2 AA. Never rely on color alone. Include loading, empty, invalid import and unavailable catalog states.
- Presets (Security Baseline, Release Quality, Strict Review, Custom) must be curated and versioned, not presented as official Salesforce policies.

### Visual quality gate
Inspect the actual running site in a browser at 375, 768 and 1440px widths (and 320px overflow check). Capture screenshots if the environment supports it; review hierarchy, spacing, alignment, contrast, density, focus, and long rule names. Test every wizard step with realistic data. Iterate on visible defects before declaring completion. Do not claim screenshot or browser verification if unavailable. Avoid decorative imagery; the functional interface is the product.

## 9. Security and performance
Render upstream descriptions and examples as text or sanitized markup. Do not evaluate rule metadata as code. Restrict documentation links to trusted HTTPS URLs. No arbitrary URL fetching, shell interpolation, remote XML entities or secret collection. Do not introduce a backend. Lazy-load catalog versions, debounce search and virtualize large lists when necessary.

## 10. Testing and acceptance criteria
- Catalog build fails on unresolved references, duplicate rules and invalid metadata.
- All supported rules in the pinned distribution are discoverable, including deprecated rules with warnings.
- Selecting and clearing categories updates individual selections correctly.
- Property editors reflect actual supported types and defaults; invalid overrides block export.
- XML escaping works for ampersands, quotes, angle brackets and Unicode.
- Identical state produces identical XML; exported files load successfully in pinned PMD.
- Apex and Visualforce rules do not leak into incompatible outputs.
- SFGE configuration is not emitted as PMD XML.
- Import/export preserves supported selections and overrides; unsupported input is reported.
- Navigation and reload preserve state; keyboard and mobile workflows pass end-to-end tests.
- CI checks Python unittest, catalog integrity, pinned PMD runtime validation and static asset references. Use a native browser test page with assertion helpers for JavaScript and browser smoke tests using available installed browser skills; no npm-based test dependencies.

## 11. Implementation sequence
1. Inspect installed skills; scaffold native HTML, CSS, ES modules, state validation and test infrastructure.
2. Pin PMD and ingest actual upstream Apex and Visualforce rules; build catalog and master XML.
3. Implement engine/category/rule selection and search.
4. Implement metadata-driven property editors and presets.
5. Implement deterministic XML generator, preview, validation and downloads.
6. Implement import, persistence, version migration and accessibility.
7. Add verified SFGE adapter after confirming scope and version-specific configuration format.
8. Run acceptance tests, verify the root static site, and publish through GitHub Pages from the main branch. Publish documentation with supported versions and limitations.

## 12. Reference documentation
- PMD: https://docs.pmd-code.org/
- PMD source: https://github.com/pmd/pmd
- Salesforce Code Analyzer: https://developer.salesforce.com/docs/platform/salesforce-code-analyzer/overview

These are starting references; verify exact version-specific rules, properties, licenses and CLI commands during implementation. This document is a specification, not a claim that the website or rule catalog has already been built or tested.


## 13. Mandatory GitHub Pages deployment
- Publish directly from the main branch, repository root (`/`). The root `index.html` is the actual website, not a source template or folder. Commit `.nojekyll`, assets and browser-readable catalogs. No compilation or generated docs directory.
- Load scripts with `<script type="module" src="./assets/js/app.js"></script>` and CSS with relative paths. Resolve catalog URLs relative to the document or module as appropriate; never assume the domain root. Use hash navigation or in-page wizard state.
- For local development run `python -m http.server 8000` from the repository root and open `http://localhost:8000/`. Do not expect fetch or ES modules to work reliably over file://.
- Use Python maintenance scripts to regenerate and validate committed catalogs only when upstream rules change. CI checks reproducibility, tests, PMD compatibility and relative asset references; no website build or dependency installation is needed beyond optional verification tools. Do not automatically push generated files with the default GitHub token or bypass branch protection.
- GitHub Settings → Pages → Deploy from a branch → main → / (root) → Save. Expected URL: `https://<username>.github.io/sf-rulestudio/` (assuming that repository name).
- Root publishing makes committed repository files potentially publicly accessible. Never commit credentials, private source code, customer data or sensitive configuration. Retain upstream licenses.
- Verify the published HTTPS URL, asset/catalog requests, wizard, import, copy, downloads, refresh and hash navigation. Report actual deployment status and any unavailable checks. The specification itself does not deploy the website.

## 14. Native implementation guardrails
Use DOMParser for local XML after rejecting DOCTYPE and ENTITY declarations and enforcing size limits; detect parsererror and validate namespace and structure. Render text via textContent, not innerHTML. Browser validation is structural and metadata-based; XSD and actual PMD runtime validation belong in offline CI. Use localStorage with schema version and graceful failure handling. Use Clipboard API with a manual-copy fallback. Download with Blob and object URLs, then revoke safely. Use plain CSS media queries, Grid and Flexbox; no external CDN dependencies. Optional ZIP export is deferred unless it can be implemented safely without adding dependencies. Keep individual file downloads available. Do not add frameworks or build tooling for convenience.
