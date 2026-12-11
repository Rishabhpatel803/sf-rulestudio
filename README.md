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

## Compatibility

PMD **7.25.0** includes 70 Apex rules, 3 Visualforce rules, and 3 HTML rules in the app. The catalog includes deprecated rules where present in PMD. Salesforce Graph Engine is planned for a later release. [PMD 7.25.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.25.0)

**Apply Apex ruleset** loads compatible Apex priorities and properties from the supplied XML into the editable draft. The versioned Apex XML carries those overrides. Configure shows PMD defaults and property help so you can edit the supplied values or reset to PMD defaults. PMD 7.25.0 omits two supplied rule names, `ApexUnitTestClassShouldHaveRunRelevantTestsAnnotation` and `InvocableClassNoArgConstructor`. [Supplied Apex ruleset](./repository/pmd/version/apex/apexpmdruleset.xml) · [Versioned Apex ruleset](./repository/pmd/7.25.0/apex/apexpmdruleset.xml)

The wizard stores its draft in the browser. Optional JSON downloads include the pinned PMD version and selected settings. Browser checks cover rule compatibility, property metadata, and XML structure. The pinned PMD runtime checks Java pattern syntax and reports violations when it runs against your project.

## Publishing

GitHub Pages publishes the root of `main`. The [`.nojekyll` file](./.nojekyll) tells Pages to serve the static site directly. The catalog builder reads the [supplied Apex ruleset](./repository/pmd/version/apex/apexpmdruleset.xml) to reproduce the preset's priorities and properties.
