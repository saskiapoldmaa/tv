"""Offline tests; all provider responses in this file are synthetic test fixtures."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("updater", ROOT / "update.py")
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


class DashboardTests(unittest.TestCase):
    def test_market_daily_change(self):
        first = int(datetime(2025, 1, 2, 14, 30, tzinfo=timezone.utc).timestamp())
        second = first + 86400
        fixture = {"chart":{"result":[{"meta":{"regularMarketTime":second+1800,
            "regularMarketPrice":110,"exchangeTimezoneName":"America/New_York","currency":"USD","symbol":"ANT"},
            "timestamp":[first,second],"indicators":{"quote":[{"close":[100,109]}]}}]}}
        item = updater.parse_market(fixture, "ANT")
        self.assertEqual(item["provider_symbol"],"ANT")
        with self.assertRaises(ValueError):
            updater.parse_market(fixture, "INTC")
        self.assertAlmostEqual(item["change"],10)
        self.assertEqual(item["price"],110)
        self.assertEqual(item["observed_at"],second+1800)
        self.assertEqual(item["history"],[100,109])

    def test_retain_observation(self):
        old = {"fetched_at":123,"attempted_at":123,"error":None,"value":{"price":42}}
        def failure():
            raise OSError("provider offline")
        new = updater.update_record(old, failure)
        self.assertEqual(new["fetched_at"],123)
        self.assertEqual(new["value"],old["value"])
        self.assertIn("provider offline",new["error"])
        self.assertIsNone(old["error"])

    def test_unavailable(self):
        def fail():
            raise OSError("offline")
        record = updater.update_record(None,fail)
        self.assertIsNone(record["value"])
        self.assertIsNone(record["fetched_at"])
        self.assertTrue(record["error"])

    def test_rss_age(self):
        xml = b"""<rss><channel><item><title>Fixture headline - Test</title><source>Test</source><link>https://example.invalid/story</link><pubDate>Thu, 02 Jan 2025 10:00:00 GMT</pubDate></item><item><title>Old fixture</title><link>https://example.invalid/old</link><pubDate>Tue, 31 Dec 2024 10:00:00 GMT</pubDate></item></channel></rss>"""
        t=int(datetime(2025,1,2,12,tzinfo=timezone.utc).timestamp())
        with patch.object(updater,"get",return_value=xml), patch.object(updater,"now",return_value=t):
            items=updater.news("https://example.invalid")
        self.assertEqual(len(items),1)
        self.assertEqual(items[0]["title"],"Fixture headline")

    def test_atomic_write(self):
        with tempfile.TemporaryDirectory() as d:
            output=Path(d)/"data.json"
            output.write_text("{}")
            with patch.object(updater,"OUTPUT",output):
                updater.write_snapshot({"schema":1})
            self.assertEqual(json.loads(output.read_text()),{"schema":1})
            self.assertFalse(output.with_suffix(".tmp").exists())

    def test_published_seed_has_no_values(self):
        snapshot=json.loads((ROOT/"public/data.json").read_text())
        self.assertIsNone(snapshot["generated_at"])
        for r in [snapshot["weather"]]+list(snapshot["markets"].values())+list(snapshot["news"].values()):
            self.assertIsNone(r["value"])


if __name__ == "__main__":
    unittest.main()
