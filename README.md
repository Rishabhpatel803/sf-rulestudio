# SF RuleStudio

SF RuleStudio is a static configurator for Salesforce PMD rulesets. Choose **Generate PMD XML** to configure Apex, Visualforce, and HTML rules, then preview and download combined or language-specific XML. Drafts stay in local browser storage. Static analysis is one part of a release review.

## Run locally

From the repository root, run `python -m http.server 8000` and open `http://localhost:8000/`. The site uses native browser modules and requires an HTTP server.

## Compatibility

PMD **7.25.0** includes 70 Apex rules, 3 Visualforce rules, and 3 HTML rules in the app. The catalog includes deprecated rules where present in PMD. Salesforce Graph Engine is planned for a later release. [PMD 7.25.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.25.0)

**Apply Apex ruleset** loads compatible Apex priorities and properties from the supplied XML into the editable draft. The versioned Apex XML carries those overrides. Configure shows PMD defaults and property help so you can edit the supplied values or reset to PMD defaults. PMD 7.25.0 omits two supplied rule names, `ApexUnitTestClassShouldHaveRunRelevantTestsAnnotation` and `InvocableClassNoArgConstructor`. [Supplied Apex ruleset](./repository/pmd/version/apex/apexpmdruleset.xml) · [Versioned Apex ruleset](./repository/pmd/7.25.0/apex/apexpmdruleset.xml)

XML imports use the version shown in the masthead. Import supports explicit PMD rule references, known category references with named exclusions, explicit priority and supported property overrides, and file patterns. The import dialog reports unsupported constructs before replacing the current draft. JSON includes the pinned PMD version. Browser checks cover rule compatibility, property metadata and XML structure. Run the exported ruleset locally with the pinned PMD version to check Java pattern syntax and inspect any violations.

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

Publish the `main` branch from `/ (root)` in GitHub Settings → Pages → Deploy from a branch. The root `index.html` and `.nojekyll` are ready for that configuration. Keep Salesforce CLI state and private configuration out of the published repository.

## Skills

The installed `frontend-design` skill guided the workbench layout, typography and visual review. The installed `computer-use:computer-use` skill guided browser inspection setup. Native Chromium tests provide the reproducible browser checks.
