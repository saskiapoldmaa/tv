"""Offline workflow fixtures; simulate a new checkout for each run, no live HTTP."""
import copy
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import update
import pages_state as state

SYMBOLS = ["^GSPC", "NVDA", "ANT", "AAPL", "MSFT", "INTC", "BTC-USD", "EURUSD=X"]
BASE = 1760000000
PAGES = "https://fixture.invalid/dashboard"
ROOT = Path(__file__).resolve().parents[1]
SEED = (ROOT / "public/data.json").read_bytes()


class FreshRunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.tick = BASE
        clock = patch.object(update, "now", side_effect=lambda: self.tick)
        clock.start()
        self.addCleanup(clock.stop)

    def fail(self, *args):
        raise OSError("fixture offline")

    def run_fresh(self, name, prior=None, failures=(), fallback=None, published=False):
        # Mimic Actions: clean checkout, restore, force refresh via publish CLI.
        target = self.root / name / "public" / "data.json"
        target.parent.mkdir(parents=True)
        target.write_bytes(SEED)
        def market(symbol):
            if symbol in failures:
                self.fail()
            return {"price": 100 + self.tick - BASE, "change": 1, "history": [99, 100],
                    "observed_at": self.tick - 60, "currency": "USD", "provider_symbol": symbol}
        def weather():
            if "weather" in failures:
                self.fail()
            return {"temperature": 2, "observed_at": self.tick - 300}
        def news(url):
            key = next(k for k,v in update.FEEDS.items() if v == url)
            if key in failures:
                self.fail()
            return [{"title": "Fixture " + key, "source": "Fixture", "url": "https://example.invalid/test",
                     "published_at": self.tick - 600}]
        def public_fetch(*args):
            if fallback is None:
                raise HTTPError(PAGES, 404, "No site yet", {}, None)
            return copy.deepcopy(fallback)
        with patch.object(update, "OUTPUT", target), patch.object(state, "fetch_json", side_effect=public_fetch), \
             patch.object(state, "previously_published", return_value=published), \
             patch.object(update, "market", side_effect=market), patch.object(update, "weather", side_effect=weather), \
             patch.object(update, "news", side_effect=news), patch.object(sys, "argv", ["update.py", "--publish"]):
            restored = state.restore(prior, PAGES)
            update.main()  # must not exit nonzero on a total provider outage
        result = json.loads(target.read_text())
        self.assertEqual(result["generated_at"], self.tick)
        self.assertEqual(result["config"]["watchlist"], SYMBOLS)
        state.validate(result)
        return target, result, restored

    def assert_retained(self, old, new):
        self.assertEqual(new["value"], old["value"])
        self.assertEqual(new["fetched_at"], old["fetched_at"])
        self.assertGreater(new["attempted_at"], old["attempted_at"])
        self.assertIsNotNone(new["error"])

    def test_success_partial_total_across_fresh_runners(self):
        path, first, restored = self.run_fresh("run1")
        self.assertEqual(restored, "first run")
        self.assertTrue(all(r["error"] is None for r in self.records(first)))
        self.tick += 900
        path2, second, restored = self.run_fresh("run2", path, ["ANT", "weather", "Nordic"])
        self.assertEqual(restored, "artifact")
        self.assert_retained(first["markets"]["ANT"], second["markets"]["ANT"])
        self.assert_retained(first["weather"], second["weather"])
        self.assert_retained(first["news"]["Nordic"], second["news"]["Nordic"])
        self.assertGreater(second["markets"]["INTC"]["fetched_at"], first["markets"]["INTC"]["fetched_at"])
        self.assertNotEqual(second["news"]["Top"]["value"], first["news"]["Top"]["value"])
        self.tick += 900
        path3, third, _ = self.run_fresh("run3", path2, SYMBOLS + ["weather"] + list(update.FEEDS))
        for old, new in zip(self.records(second), self.records(third)):
            self.assert_retained(old, new)
        # Recovery after failure updates fetch time and clears error.
        self.tick += 900
        _, fourth, _ = self.run_fresh("run4", path3)
        self.assertTrue(all(r["error"] is None for r in self.records(fourth)))
        self.assertEqual(fourth["markets"]["ANT"]["fetched_at"], self.tick)

    def test_first_run_total_failure(self):
        _, blank, restored = self.run_fresh("first-failure", failures=SYMBOLS + ["weather"] + list(update.FEEDS))
        self.assertEqual(restored, "first run")
        for record in self.records(blank):
            self.assertIsNone(record["value"])
            self.assertIsNone(record["fetched_at"])
            self.assertIsNotNone(record["error"])

    def test_public_fallback_after_expiry(self):
        _, first, _ = self.run_fresh("first")
        self.tick += 900
        _, second, restored = self.run_fresh("fallback", failures=["ANT"], fallback=first, published=True)
        self.assertEqual(restored, "published snapshot")
        self.assert_retained(first["markets"]["ANT"], second["markets"]["ANT"])

    def test_restore_failure_does_not_write_blank(self):
        target = self.root / "data.json"
        target.write_bytes(SEED)
        with patch.object(update, "OUTPUT", target), patch.object(state, "previously_published", return_value=True):
            for error in (HTTPError(PAGES, 404, "Missing", {}, None), HTTPError(PAGES, 503, "Offline", {}, None)):
                with patch.object(state, "fetch_json", side_effect=error), self.assertRaises(HTTPError):
                    state.restore(None, PAGES)
            with patch.object(state, "fetch_json", return_value={"schema": 1}), self.assertRaises(ValueError):
                state.restore(None, PAGES)
            with self.assertRaises(ValueError):
                state.restore(target, PAGES)
        self.assertEqual(target.read_bytes(), SEED)

    @staticmethod
    def records(data):
        return list(data["markets"].values()) + [data["weather"]] + list(data["news"].values())


class ArtifactTests(unittest.TestCase):
    def test_choose_latest_default_branch_nonexpired(self):
        def row(i, branch="main", expired=False, repo=7):
            return {"id":i, "name":state.ARTIFACT, "expired":expired,
                    "created_at":f"2026-01-01T00:00:{i:02d}Z", "workflow_run":
                    {"id":i+100,"repository_id":7,"head_repository_id":repo,"head_branch":branch}}
        rows = [row(1), row(4), row(6,"other"), row(2), row(9,expired=True), row(8,repo=8)]
        with patch.dict(os.environ, {"DEFAULT_BRANCH":"main","GITHUB_REPOSITORY_ID":"7"}), \
             patch.object(state,"api",return_value={"artifacts":rows}):
            self.assertEqual(state.find_artifact()["id"],4)
        with patch.object(state,"api",side_effect=OSError("GitHub down")), self.assertRaises(OSError):
            state.find_artifact()
        with patch.object(state,"api",return_value={"artifacts":[]}):
            self.assertIsNone(state.find_artifact())


if __name__ == "__main__":
    unittest.main()
