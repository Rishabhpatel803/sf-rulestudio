"""Check the catalog, provenance, rule coverage, presets and static entry paths."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

from build_catalog import LANGUAGES, REPO, ROOT, digest, q, validate_apex_policy


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and "src" in attrs:
            if attrs.get("type") != "module":
                raise ValueError("Entry scripts must use native modules")
            self.assets.add(attrs["src"])
        if tag == "link" and attrs.get("rel") in {"stylesheet", "icon"}:
            self.assets.add(attrs["href"])
        if tag == "img" and "src" in attrs:
            self.assets.add(attrs["src"])


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def validate_assets():
    for name in ["index.html", "tests/index.html"]:
        page = ROOT / name
        entry = Entry()
        entry.feed(page.read_text(encoding="utf-8"))
        check(entry.assets, f"No static assets in {name}")
        files = [(page, ref) for ref in entry.assets]
        scanned = set()
        while files:
            parent, reference = files.pop()
            check(reference.startswith(("./", "../")), f"Non-relative asset {reference}")
            child = (parent.parent / urlsplit(reference).path).resolve()
            check(child.is_relative_to(ROOT) and child.is_file(), f"Missing asset {reference}")
            if child.suffix == ".js" and child not in scanned:
                scanned.add(child)
                raw = child.read_text(encoding="utf-8")
                files.extend((child, path) for path in re.findall(r'^import\s+[^\n]+?\sfrom\s+"([^"]+)"', raw, re.M))
    check((ROOT / ".nojekyll").is_file(), "Missing .nojekyll")


def validate():
    validate_assets()
    manifest = load(REPO / "manifest.json")
    lock = load(REPO / "manifest.lock.json")
    presets = load(REPO / "presets.json")
    check(manifest["defaultVersion"] in manifest["pmd"], "Default PMD version is missing")
    check(set(manifest["pmd"]) == set(lock) and len(manifest["pmd"]) == len(lock), "Manifest and lock disagree")
    for version, release in lock.items():
        directory = REPO / "pmd" / version
        catalog = load(directory / "catalog.json")
        sources = load(directory / "sources.json")
        check(catalog["version"] == sources["version"] == version and sources["release"] == release, "Version or source mismatch")
        for name, expected in sources["files"].items():
            check(digest((directory / name).read_bytes()) == expected, f"Checksum mismatch for {name}")
        rules = {}
        for rule in catalog["rules"]:
            ref = rule["ref"]
            check(ref not in rules and rule["id"] == f"pmd:{rule['language']}:{version}:{ref}", f"Duplicate or invalid rule {ref}")
            check(rule["priority"] in range(1, 6) and rule["engine"] == "pmd", f"Invalid metadata for {ref}")
            check(len({prop["name"] for prop in rule["properties"]}) == len(rule["properties"]), f"Duplicate property for {ref}")
            rules[ref] = rule
        for language, filename in LANGUAGES.items():
            refs = set()
            for source in sorted((directory / "upstream/category" / language).glob("*.xml")):
                for rule in ET.parse(source).getroot().findall(q("rule")):
                    name = rule.get("name") or rule.attrib["ref"].rsplit("/", 1)[-1]
                    ref = f"category/{language}/{source.name}/{name}"
                    check(ref not in refs, f"Duplicate upstream rule {ref}")
                    refs.add(ref)
            master = ET.parse(directory / language / filename).getroot()
            if language == "apex":
                validate_apex_policy(master, rules.values())
            else:
                listed = [node.attrib["ref"] for node in master.findall(q("rule"))]
                check(len(listed) == len(refs) and set(listed) == refs, f"Master mismatch for {language}")
            check(refs == {ref for ref, rule in rules.items() if rule["language"] == language}, f"Catalog coverage mismatch for {language}")
        for name, refs in presets.get(version, {}).items():
            check(refs and len(set(refs)) == len(refs), f"Duplicate or empty preset {name}")
            check(all(ref in rules and not rules[ref]["deprecated"] for ref in refs),
                  f"Unavailable preset reference in {name}")
    print("Catalog, checksums, presets and static assets verified")


if __name__ == "__main__":
    validate()
