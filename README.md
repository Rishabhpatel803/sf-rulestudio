# SF RuleStudio [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/Rishabhpatel803/sf-rulestudio/badge)](https://scorecard.dev/viewer/?uri=github.com/Rishabhpatel803/sf-rulestudio)

SF RuleStudio is a browser-based builder for Salesforce PMD rulesets. Choose Apex, Visualforce, or HTML rules, adjust priorities and properties, and export XML for PMD. [Open SF RuleStudio](https://rishabhpatel803.github.io/sf-rulestudio/)

## What problem it solves

Writing a PMD ruleset by hand means looking up rule references, checking which settings your PMD version supports, and keeping the XML valid. A stale rule name or unsupported property can cause a scan to fail. SF RuleStudio brings rule selection, version-specific property help, defaults, and XML preview into one workflow.

## Who it is for

- **Salesforce developers** who want to tune Apex, Visualforce, or HTML scans and run them locally before submitting changes.
- **Tech leads and release reviewers** who decide which findings should matter most and want the team to share the same rules.
- **Build and release engineers** who maintain PMD rulesets for CI checks across Salesforce projects.

## How it fits a release workflow

Start with the supplied Apex ruleset, a curated preset, an existing PMD XML ruleset, or individual rules. Adjust thresholds and priorities to match your team's review policy. Export a combined ruleset or separate XML files per language, then commit the files alongside your Salesforce source. Local scans and CI can use the same version-controlled ruleset with the pinned PMD version.

1. Open the homepage and select **Generate PMD XML**.
2. Choose languages and rules. Select **Apply Apex ruleset** to start from the supplied Apex settings.
3. Use **Configure** to review priorities, property help, and defaults.
4. Preview and download XML. Run this command from a Salesforce project root containing `force-app` and the combined export.

```sh
pmd check --dir force-app --rulesets salesforce-ruleset.xml --format text
```

## Compatibility

Choose PMD **7.25.0** or **7.31.0** in the builder header to match your project. The selected version controls available rules, rule properties, presets, compatibility notes, imports, and XML export. PMD 7.31.0 is the default and includes 72 Apex rules, 3 Visualforce rules, and 3 HTML rules; PMD 7.25.0 includes 70 Apex rules, 3 Visualforce rules, and 3 HTML rules. The catalogs include deprecated rules where present in PMD. Salesforce Graph Engine is planned for a later release. [PMD 7.31.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.31.0); [PMD 7.25.0 release](https://github.com/pmd/pmd/releases/tag/pmd_releases/7.25.0)

**Apply Apex ruleset** loads the priorities and properties from the Apex XML for the selected PMD version into the editable draft. Configure shows property help and lets you edit the preset values or reset them to PMD defaults. [PMD 7.31.0 Apex ruleset](./repository/pmd/7.31.0/apex/apexpmdruleset.xml)

To continue editing your own ruleset, open the builder, choose **Import PMD XML**, and select a PMD 2.0 ruleset file. RuleStudio resolves references against the selected PMD version and opens the imported configuration in Review. Import replaces the current draft after confirmation when it contains selected rules; unsupported or unknown references are reported for correction or use with a compatible PMD version.

The wizard saves its draft in browser storage for up to one week after the last edit, then removes it when RuleStudio is next opened. Use **Save configuration JSON** to keep a copy longer and **Import PMD XML** or the comparison tool to load it later. Before preview and download, generated XML is checked for well-formedness and against the PMD ruleset 2.0.0 schema structure; problems appear in Review and Export. The pinned PMD runtime checks Java pattern syntax and reports violations when it runs against your project.Browser checks cover rule compatibility, property metadata, and XML structure. CI also runs the browser-generated ruleset and each supplied language ruleset against sample sources with the pinned PMD runtime, checking that PMD can load and execute them.
