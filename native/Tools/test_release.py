"""Run with python native/Tools/test_release.py. No engine or network required."""
import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import publish
import release

TAG = "v2.0.0-rc.1"
SHA = "a" * 40


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.out = self.root / "packages"
        self.out.mkdir()

    def create(self, system, skip=None):
        linux = system == "Linux"
        stage = self.root / system
        dest = self.out / release.filename(TAG, system)
        files = release.COMMON | release.LAUNCH[system] | {
            release.RUNTIME[system], release.SHIPPING[system],
            *(f"{system}/Regicida/Content/Paks/game.{ext}" for ext in ("pak", "ucas", "utoc"))}
        for name in files:
            if name == skip:
                continue
            path = stage / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(b"\x7fELF\x02fixture" if linux else b"MZfixture")
            path.chmod(0o755)
        release.pack(stage, dest, TAG, system, SHA)
        return dest

    def test_archive_identity(self):
        for system in ("Windows", "Linux"):
            archive = self.create(system)
            with self.assertRaises(ValueError):
                release.verify(archive, TAG, system, "b" * 40)
        for tag in ("v1", "master", "v1.0.2 bad", "v1.2.3/next"):
            with self.assertRaises(ValueError):
                release.filename(tag, "Linux")

    def test_missing_executable(self):
        with self.assertRaises(ValueError):
            self.create("Windows", release.SHIPPING["Windows"])

    @patch("publish.summary")
    @patch("publish.gh")
    @patch("publish.api")
    def test_draft_then_complete(self, api, gh, summary):
        draft = {"id": 17, "draft": True, "tag_name": TAG, "assets": []}
        uploaded = {}
        published = []

        def request(route, *args):
            if "/commits/" in route:
                return {"sha": SHA}
            if "?per_page" in route:
                return [[draft]]
            if "PATCH" in args:
                published.append(args)
                return {"html_url": "https://example.invalid"}
            return draft

        def cli(*args, **kwargs):
            if args[0] == "api":
                index = int(args[1].split("/")[-1])
                kwargs["stdout"].write(uploaded[draft["assets"][index]["name"]])
                return
            for name in args[3:args.index("--repo")]:
                path = Path(name)
                uploaded[path.name] = path.read_bytes()
            draft["assets"] = [
                dict(name=n, id=i, digest="sha256:" + hashlib.sha256(b).hexdigest(), state="uploaded")
                for i, (n, b) in enumerate(uploaded.items())]

        api.side_effect, gh.side_effect = request, cli
        with self.subTest("staged publication"):
            publish.publish("test/test", TAG, SHA, [], self.out)
            self.assertFalse(published)
            self.create("Linux")
            publish.publish("test/test", TAG, SHA, ["Linux"], self.out)
            self.assertFalse(published)
            self.assertIn(release.filename(TAG, "Linux"), uploaded)
            self.create("Windows")
            publish.publish("test/test", TAG, SHA, ["Windows"], self.out)
            self.assertEqual(len(published), 1)
            self.assertIn("prerelease=true", published[0])
            self.assertEqual(len(uploaded["SHA256SUMS.txt"].splitlines()), 2)


if __name__ == "__main__":
    unittest.main()
