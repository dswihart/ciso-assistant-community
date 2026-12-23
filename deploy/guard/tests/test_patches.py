"""PATCHES.md against git: no upstream file is edited without a patch number.

    python -m unittest discover -s deploy/guard/tests

Needs the tag v4.5.0. If git does not know it: git fetch --tags.
"""

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BASE = "v4.5.0"


def changed(*more):
    command = ["git", "-c", "core.quotepath=off", "diff", "--no-renames", "--name-only", *more]
    return set(subprocess.run(command, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", check=True).stdout.split("\n")) - {""}


def edited():
    """Upstream files that differ from upstream. New files of our own do not count."""
    return changed("--diff-filter=a", BASE)


def enterprise():
    """Changes in the folder with the other licence, new files too."""
    return changed(BASE, "--", "enterprise")


class Patches(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = (ROOT / "PATCHES.md").read_text(encoding="utf-8")
        lists = re.findall(r"^```text\n(.*?)^```", cls.text, re.M | re.S)
        cls.listed = [line.split()[-1] for part in lists for line in part.splitlines()]

    def test_every_edited_upstream_file_has_a_patch(self):
        self.assertEqual(sorted(edited() - set(self.listed)), [])

    def test_a_file_that_is_upstream_again_leaves_the_list(self):
        self.assertEqual(sorted(set(self.listed) - edited()), [])
        self.assertEqual(len(self.listed), len(set(self.listed)), "a file stands in the list twice")

    def test_the_number_of_edited_files_is_right(self):
        self.assertIn(f"\n{len(edited())} upstream files are edited today.\n", self.text)

    def test_nothing_under_enterprise_is_changed(self):
        self.assertEqual(sorted(enterprise()), [])

    def test_each_patch_says_why_and_until_when(self):
        patches = re.split(r"^## (?=\d+\. )", self.text, flags=re.M)[1:]
        self.assertTrue(1 <= len(patches) <= 10, len(patches))
        self.assertEqual([int(p.split(".")[0]) for p in patches], list(range(1, len(patches) + 1)))
        for patch in patches:
            for line in "- Reason: ", "- Upstream link: ", "- Ends when: ":
                self.assertIn(line, patch, patch.splitlines()[0])


if __name__ == "__main__":
    unittest.main()
