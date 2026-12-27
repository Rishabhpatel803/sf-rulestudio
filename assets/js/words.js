export const stepInfo = [
  ["Engine", "Choose your analysis engines", "Set the languages and PMD version for this ruleset."],
  ["Categories", "Select rule categories", "Add or clear every rule in a category, then refine your choices."],
  ["Rules", "Choose individual rules", "Filter rules and inspect their descriptions, priorities and examples."],
  ["Configure", "Configure selected rules", "Change individual priorities and properties as needed."],
  ["Review", "Review your ruleset", "Check selections, restore PMD rule defaults and review the XML output format."],
  ["Compare", "Compare rulesets", "Review rule and settings differences before applying another ruleset."],
  ["Export", "Export your ruleset", "Preview and download PMD XML or save your editable configuration."],
];

export function selectLabel(priority) {
  if (priority === 1) return "1 (highest)";
  if (priority === 5) return "5 (lowest)";
  return String(priority);
}
