export function download(filename, body, mime) {
  const url = URL.createObjectURL(new Blob([body], {type: mime + ";charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyXml(xml, fallback) {
  try {
    await navigator.clipboard.writeText(xml);
    return true;
  } catch {
    fallback.hidden = false;
    fallback.value = xml;
    fallback.focus();
    fallback.select();
    return false;
  }
}

export function highlightXml(xml, parent) {
  const matches = /("[^"]*"|'[^']*')|(<\/?[\w:-]+|\/?>)|([\w:-]+)(?==)/g;
  let position = 0;
  for (const match of xml.matchAll(matches)) {
    parent.append(xml.slice(position, match.index));
    const span = document.createElement("span");
    span.className = match[1] ? "value" : match[2] ? "tag" : "attribute";
    span.textContent = match[0];
    parent.append(span);
    position = match.index + match[0].length;
  }
  parent.append(xml.slice(position));
}
