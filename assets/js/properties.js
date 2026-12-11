export function xmlSafe(value) {
  return typeof value === "string" && !/[^\x09\x0a\x0d\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value);
}

// Check the portable structure. PMD uses Java Pattern, including constructs JavaScript rejects.
export function patternError(value) {
  if (!xmlSafe(value) || !value.trim()) return "Enter a nonempty Java regular expression.";
  let groups = 0;
  let classes = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === "\\" && (!quoted || value[i + 1] === "E")) {
      if (++i >= value.length) return "Complete the trailing escape.";
      if (value[i] === "Q") quoted = true;
      if (value[i] === "E") quoted = false;
    } else if (!quoted) {
      // Java allows literal ] when it is the first member of a character class.
      if (char === "[") classes++;
      if (char === "]" && classes && !["[", "[^"].some(s => value.slice(i - s.length, i) === s)) classes--;
      if (!classes && char === "(") groups++;
      if (!classes && char === ")" && --groups < 0) return "Unmatched closing parenthesis.";
    }
  }
  // Comments mode can contain parentheses and brackets inside comments.
  if ((groups || classes) && !value.includes("(?x") && !value.includes("x:")) return "Check unclosed parentheses or character classes.";
  return "";
}

export function propertyError(descriptor, value) {
  if (!descriptor || descriptor.type === "unknown") return "Property is unavailable in the editor.";
  if (!xmlSafe(value)) return "Remove characters XML 1.0 cannot represent.";
  const {type, min, max, options} = descriptor;
  if (["integer", "number"].includes(type)) {
    const pattern = type === "integer" ? /^[+-]?\d+$/ : /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
    const number = Number(value);
    if (!pattern.test(value) || !Number.isFinite(number) || (type === "integer" && !Number.isSafeInteger(number))) {
      return type === "integer" ? "Enter a whole number." : "Enter a number.";
    }
    if (min !== undefined && number < min) return "Minimum is " + min + ".";
    if (max !== undefined && number > max) return "Maximum is " + max + ".";
  }
  if (type === "boolean" && !["true", "false"].includes(value)) return "Choose true or false.";
  if (type === "enum" && !options.includes(value)) return "Choose an available value.";
  if (type === "regex" && value !== descriptor.defaultValue) return patternError(value);
  if (type === "list" && /[\r\n]/.test(value)) return "Enter the list on one line using PMD’s comma-separated syntax.";
  return "";
}
