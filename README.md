# SF RuleStudio

SF RuleStudio is a browser-based builder for Salesforce PMD rulesets. Choose Apex, Visualforce, or HTML rules, adjust priorities and properties, and export XML for PMD. [Open SF RuleStudio](https://rishabhpatel803.github.io/sf-rulestudio/)

## What problem it solves

Writing a PMD ruleset by hand means looking up rule references, checking which settings your PMD version supports, and keeping the XML valid. A stale rule name or unsupported property can cause a scan to fail. SF RuleStudio brings rule selection, version-specific property help, defaults, and XML preview into one workflow.

## Who it is for

- **Salesforce developers** who want to tune Apex, Visualforce, or HTML scans and run them locally before submitting changes.
- **Tech leads and release reviewers** who decide which findings should matter most and want the team to share the same rules.
- **Build and release engineers** who maintain PMD rulesets for CI checks across Salesforce projects.

## How it fits a release workflow

Start with the supplied Apex ruleset, a curated preset, or individual rules. Adjust thresholds and priorities to match your team's review policy. Export a combined ruleset or separate XML files per language, then commit the files alongside your Salesforce source. Local scans and CI can use the same version-controlled ruleset with the pinned PMD version.

1. Open the homepage and select **Generate PMD XML**.
2. Choose languages and rules. Select **Apply Apex ruleset** to start from the supplied Apex settings.
3. Use **Configure** to review priorities, property help, and defaults.
4. Preview and download XML. Run this command from a Salesforce project root containing `force-app` and the combined export.

```sh
pmd check --dir force-app --rulesets salesforce-ruleset.xml --format text
```

## Run locally

From the repository root, run `python -m http.server 8000` and open `http://localhost:8000/`. The site uses native browser modules and requires an HTTP server.

## Compatibility

PMD **7.25.0** includes 70 Apex rules, 3 Visualforce rules, and 3 HTML rules in the app. The catalog includes deprecated rules where present in PMD. Salesforce Graph Engine is planned for a later release. [PMD 7.25.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.25.0)

**Apply Apex ruleset** loads compatible Apex priorities and properties from the supplied XML into the editable draft. The versioned Apex XML carries those overrides. Configure shows PMD defaults and property help so you can edit the supplied values or reset to PMD defaults. PMD 7.25.0 omits two supplied rule names, `ApexUnitTestClassShouldHaveRunRelevantTestsAnnotation` and `InvocableClassNoArgConstructor`. [Supplied Apex ruleset](./repository/pmd/version/apex/apexpmdruleset.xml) · [Versioned Apex ruleset](./repository/pmd/7.25.0/apex/apexpmdruleset.xml)

The wizard stores its draft in the browser. Optional JSON downloads include the pinned PMD version and selected settings. Browser checks cover rule compatibility, property metadata, and XML structure. The pinned PMD runtime checks Java pattern syntax and reports violations when it runs against your project.

## Verification and maintenance

Use the ZIP listed in [the release lock](./repository/manifest.lock.json). The catalog builder verifies the archive checksum, preserves upstream files byte for byte, and reads property descriptors and defaults from the loaded PMD runtime. The version directory contains its license, file checksums, local XSD and explicit rule masters for catalog coverage.

```sh
python scripts/build_catalog.py /path/to/pmd-dist-7.25.0-bin.zip
python scripts/build_catalog.py /path/to/pmd-dist-7.25.0-bin.zip --check
python -m unittest discover -s tests
python scripts/verify_browser.py google-chrome /tmp/browser-ruleset.xml
pmd check --dir tests/fixtures --rulesets /tmp/browser-ruleset.xml --format text --no-cache --no-fail-on-violation
```

The Java files are offline PMD verification helpers. The website needs no Java installation, build step or third-party browser dependencies. CI checks reproducibility, asset references, native browser assertions, the local XSD, and PMD execution. The browser test page also runs at `/tests/`.

## GitHub Pages

GitHub Pages publishes the root of the `main` branch. The site uses native browser modules and needs no build step. Keep Salesforce CLI state and private configuration out of the published repository.

## Skills

The installed `frontend-design` skill guided the workbench layout, typography and visual review. The installed `computer-use:computer-use` skill guided browser inspection setup. Native Chromium tests provide the reproducible browser checks.
