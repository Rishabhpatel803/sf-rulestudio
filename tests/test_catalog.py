import sys
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build_catalog import assemble
from validate_catalog import validate


class CatalogTests(unittest.TestCase):
    def test_committed_sources_and_assets(self):
        validate()

    def test_duplicate_rule_rejected(self):
        category = ET.fromstring('''<ruleset xmlns="http://pmd.sourceforge.net/ruleset/2.0.0">
          <rule name="Example"/><rule name="Example"/></ruleset>''')
        with self.assertRaisesRegex(ValueError, "duplicate"):
            assemble("7.25.0", {}, {}, {"category/apex/design.xml": category}, {})

    def test_dangling_reference_rejected(self):
        category = ET.fromstring('''<ruleset xmlns="http://pmd.sourceforge.net/ruleset/2.0.0">
          <rule name="Alias" ref="category/apex/design.xml/Missing"/></ruleset>''')
        with self.assertRaisesRegex(ValueError, "Unresolved"):
            assemble("7.25.0", {}, {}, {"category/apex/design.xml": category}, {})

    def test_invalid_priority_rejected(self):
        category = ET.fromstring('''<ruleset xmlns="http://pmd.sourceforge.net/ruleset/2.0.0">
          <rule name="Example"/></ruleset>''')
        path = "category/apex/design.xml"
        with self.assertRaisesRegex(ValueError, "Invalid priority"):
            assemble("7.25.0", {}, {}, {path: category}, {path + "/Example": {"priority": 9}})


if __name__ == "__main__":
    unittest.main()
