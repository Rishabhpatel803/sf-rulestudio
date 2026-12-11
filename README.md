# SF RuleStudio

SF RuleStudio is a static configurator for Salesforce PMD rulesets. Choose Apex and Visualforce rules, adjust properties and priorities, then review and download XML. Drafts stay in local browser storage. Static analysis is one part of a release review.

## Run locally

From the repository root, run `python -m http.server 8000` and open `http://localhost:8000/`. The site uses native browser modules and requires an HTTP server.

## Compatibility

PMD **7.25.0** is the installed catalog version. The browser supports 70 Apex rules and 3 Visualforce rules, including deprecated rules where present in PMD. The HTML master and metadata are retained for maintenance. The configure-and-export flow targets Apex and Visualforce. The supplied policy samples are under `repository/pmd/version/`, alongside the separate generated version directory.

Presets are curated starting points for this app. Review the selections before using them in a release process. The Salesforce Graph Engine card is disabled pending a pinned Salesforce Code Analyzer adapter. SFMD requires clarification before an additional engine can be implemented. [PMD 7.25.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.25.0) · [Salesforce Graph Engine configuration](https://developer.salesforce.com/docs/platform/salesforce-code-analyzer/guide/engine-sfge.html)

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
