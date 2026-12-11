"""Regenerate the checked-in PMD catalog using the pinned release distribution."""
import argparse
import base64
import hashlib
import io
import json
from copy import deepcopy
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / "repository"
NS = "http://pmd.sourceforge.net/ruleset/2.0.0"
XSI = "http://www.w3.org/2001/XMLSchema-instance"
LANGUAGES = {"apex": "apexpmdruleset.xml", "html": "htmlruleset.xml", "visualforce": "vfruleset.xml"}
APEX_POLICY = REPO / "pmd/version/apex/apexpmdruleset.xml"
ET.register_namespace("", NS)
ET.register_namespace("xsi", XSI)


def q(tag):
    return f"{{{NS}}}{tag}"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dump(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def clean(node):
    return "" if node is None else "".join(node.itertext()).strip()


def decode(data):
    return base64.b64decode(data).decode()


def runtime_metadata(dist, categories):
    command = ["java", "-cp", str(dist / "lib" / "*"), str(ROOT / "scripts/PmdMetadata.java"), *categories]
    result = subprocess.run(command, capture_output=True, encoding="utf-8", check=True)
    rules = {}
    for line in result.stdout.splitlines():
        kind, *parts = line.split("\t")
        if kind == "RULE":
            ref, priority, deprecated = parts
            if ref in rules:
                raise ValueError(f"Duplicate runtime rule {ref}")
            current = {"priority": int(priority), "deprecated": deprecated == "true", "properties": []}
            rules[ref] = current
        elif kind == "PROP":
            name, description, type_, default, constraints, bounds, options = parts
            prop = dict(name=decode(name), description=decode(description), type=type_,
                        defaultValue=decode(default), serialization="attribute")
            if constraints:
                prop["constraints"] = decode(constraints).splitlines()
            for bound in decode(bounds).splitlines():
                key, value = bound.split("=", 1)
                if key in {"min", "max"} and type_ in {"integer", "number"}:
                    prop[key] = (int if type_ == "integer" else float)(value)
            if type_ == "integer":
                prop.setdefault("min", -2147483648)
                prop.setdefault("max", 2147483647)
                if "Should be positive" in prop.get("constraints", []):
                    prop["min"] = max(1, prop["min"])
            if options:
                prop["options"] = [decode(option) for option in options.split(",")]
            current["properties"].append(prop)
    return rules


def build(version, archive):
    lock = json.loads((REPO / "manifest.lock.json").read_text())[version]
    if digest(archive.read_bytes()) != lock["sha256"]:
        raise ValueError("PMD distribution checksum mismatch")
    prefix = f"pmd-bin-{version}/"
    original, categories = {}, {}
    with ZipFile(archive) as release:
        original["LICENSE"] = release.read(prefix + "LICENSE")
        for language in [*LANGUAGES, "core"]:
            with ZipFile(io.BytesIO(release.read(f"{prefix}lib/pmd-{language}-{version}.jar"))) as jar:
                if language == "core":
                    original["upstream/ruleset_2_0_0.xsd"] = jar.read("ruleset_2_0_0.xsd")
                else:
                    for name in sorted(jar.namelist()):
                        if name.startswith(f"category/{language}/") and not name.endswith("/"):
                            raw = jar.read(name)
                            original["upstream/" + name] = raw
                            if name.endswith(".xml"):
                                root = ET.fromstring(raw)
                                if root.findall(q("rule")):
                                    categories[name] = root
        with tempfile.TemporaryDirectory(prefix="rulestudio-") as temporary:
            for member in release.namelist():
                if member.startswith(prefix + "lib/") and member.endswith(".jar"):
                    release.extract(member, temporary)
            refs = [f"{path}/{rule.get('name') or rule.get('ref', '').rsplit('/', 1)[-1]}"
                    for path, root in categories.items() for rule in root.findall(q("rule"))]
            runtime = runtime_metadata(Path(temporary) / prefix, refs)
    return assemble(version, lock, original, categories, runtime, ET.parse(APEX_POLICY).getroot())


def apex_overrides(policy, rules):
    apex = {rule["ref"]: rule for rule in rules if rule["language"] == "apex"}
    overrides, missing, seen = {}, [], set()
    for entry in policy.findall(q("rule")):
        ref = entry.attrib["ref"]
        if not ref.startswith("category/apex/") or ref in seen:
            raise ValueError(f"Invalid or duplicate Apex policy reference {ref}")
        seen.add(ref)
        if ref not in apex:
            missing.append(ref.rsplit("/", 1)[-1])
            continue
        if set(entry.attrib) != {"ref"} or any(child.tag not in {q("priority"), q("properties")} for child in entry):
            raise ValueError(f"Unsupported Apex policy override at {ref}")
        priorities = entry.findall(q("priority"))
        lists = entry.findall(q("properties"))
        if len(priorities) > 1 or len(lists) > 1 or any(clean(node) not in "1 2 3 4 5".split() for node in priorities):
            raise ValueError(f"Invalid Apex policy priority or properties at {ref}")
        descriptors = {prop["name"]: prop for prop in apex[ref]["properties"] if prop["type"] != "unknown"}
        names = set()
        for prop in entry.findall(f"{q('properties')}/{q('property')}"):
            name = prop.get("name")
            if name not in descriptors or name in names:
                raise ValueError(f"Unavailable or duplicate Apex property {ref}/{name}")
            names.add(name)
        overrides[ref] = entry
    return overrides, missing


def assemble(version, lock, original, categories, runtime, policy=None):
    indexed = {}
    for path, root in categories.items():
        for rule in root.findall(q("rule")):
            name = rule.get("name") or (rule.get("ref") or "").rsplit("/", 1)[-1]
            ref = f"{path}/{name}"
            if not name or ref in indexed:
                raise ValueError(f"Invalid or duplicate rule {ref}")
            indexed[ref] = rule

    def resolve(ref, seen=()):
        if ref in seen or ref not in indexed:
            raise ValueError(f"Unresolved or circular rule reference {ref}")
        rule = indexed[ref]
        return [rule, *resolve(rule.attrib["ref"], (*seen, ref))] if "ref" in rule.attrib else [rule]

    rules = []
    for ref in sorted(indexed):
        chain = resolve(ref)
        path, name = ref.rsplit("/", 1)
        _, language, filename = path.split("/")
        if ref not in runtime:
            raise ValueError(f"Runtime did not load {ref}")
        meta = runtime[ref]
        if meta["priority"] not in range(1, 6):
            raise ValueError(f"Invalid priority at {ref}")
        properties = meta["properties"]
        if len({p["name"] for p in properties}) != len(properties):
            raise ValueError(f"Duplicate properties at {ref}")
        tags = []
        if "naming" in name.lower():
            tags.append("Naming")
        if any(part in name for part in ("Complexity", "Excessive", "TooMany", "Length", "Ncss")):
            tags.append("Length and complexity")
        rules.append({
            "id": f"pmd:{language}:{version}:{ref}", "engine": "pmd", "language": language,
            "version": version, "category": filename.removesuffix(".xml"), "categoryName": categories[path].attrib["name"],
            "name": name, "ref": ref, "description": next((clean(n) for r in chain if (n := r.find(q("description"))) is not None), ""),
            "message": next((r.get("message") for r in chain if r.get("message")), ""),
            "priority": meta["priority"], "deprecated": meta["deprecated"] or any(r.get("deprecated") == "true" for r in chain),
            "documentation": next((r.get("externalInfoUrl") for r in chain if r.get("externalInfoUrl")), ""),
            "examples": [clean(n) for r in chain for n in r.findall(q("example"))], "tags": tags,
            "properties": properties,
        })
    if set(runtime) != set(indexed):
        raise ValueError(f"Unexpected runtime rules: {sorted(set(runtime) - set(indexed))}")
    output = dict(original)
    output["sources.json"] = dump({
        "release": lock, "version": version, "files": {name: digest(data) for name, data in sorted(original.items())},
    })
    overrides, missing = apex_overrides(policy, rules) if policy is not None else ({}, [])
    output["catalog.json"] = dump({"schema": 1, "engine": "pmd", "version": version,
                                   "apexPolicyOmissions": missing, "rules": rules})
    for language, filename in LANGUAGES.items():
        root = ET.Element(q("ruleset"), {"name": f"PMD {version} {language} rule catalog",
                                        f"{{{XSI}}}schemaLocation": NS + " https://pmd.sourceforge.io/ruleset_2_0_0.xsd"})
        ET.SubElement(root, q("description")).text = (
            "Every Apex rule in this PMD version, with compatible priorities and properties from the supplied Apex ruleset."
            if language == "apex" and overrides else "Every rule in this pinned language catalog. Catalog input only.")
        for rule in rules:
            if rule["language"] == language:
                override = overrides.get(rule["ref"])
                if override is None:
                    ET.SubElement(root, q("rule"), {"ref": rule["ref"]})
                else:
                    root.append(deepcopy(override))
        ET.indent(root, space="  ")
        output[f"{language}/{filename}"] = ET.tostring(root, encoding="utf-8", xml_declaration=True) + b"\n"
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--version", default=json.loads((REPO / "manifest.json").read_text())["defaultVersion"])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    destination = REPO / "pmd" / args.version
    for name, data in build(args.version, args.archive).items():
        path = destination / name
        if args.check:
            if not path.is_file() or path.read_bytes() != data:
                raise SystemExit(f"Catalog output differs: {path.relative_to(ROOT)}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f"PMD {args.version} catalog {'verified' if args.check else 'generated'}")


if __name__ == "__main__":
    main()
