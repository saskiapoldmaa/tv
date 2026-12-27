"""Synthetic offline tests; fixture output is temporary and never published."""
import json
import copy
import sys
import tempfile
import unittest
import subprocess
import shutil
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import update
import pages_state

CFG = json.loads((ROOT / "config.json").read_text())
T = 1760000000


def quote(symbol, series=None):
    return {"chart":{"result":[{"meta":{"symbol":symbol,"regularMarketTime":T,
              "regularMarketPrice":123,"exchangeTimezoneName":"UTC","currency":"USD"},
              "timestamp":[T-86400,T],"indicators":{"quote":[series if series is not None else
              {"open":[100,115],"high":[125,130],"low":[95,110],"close":[120,123]}]}}]}}


class CandidateTests(unittest.TestCase):
    def test_real_fields_and_missing_ohlc(self):
        value = update.parse_market(quote("ANT"),"ANT")
        self.assertEqual(value["candles"], [[T-86400,100,125,95,120],[T,115,130,110,123]])
        incomplete = update.parse_market(quote("ANT",{"open":[100],"high":[125,100],"low":[95,110],"close":[120,123]}),"ANT")
        self.assertEqual(incomplete["candles"],[[T-86400,100,125,95,120],[T,None,None,None,None]])
        invalid = update.parse_market(quote("ANT",{"open":[100,115],"high":[99,130],"low":[95,110],"close":[120,123]}),"ANT")
        self.assertEqual(invalid["candles"][0],[T-86400,None,None,None,None])
        missing = update.parse_market(quote("ANT",{}),"ANT")
        self.assertEqual(missing["price"],123)
        self.assertIsNone(missing["change"])
        self.assertTrue(all(b[1:] == [None]*4 for b in missing["candles"]))
        with self.assertRaises(ValueError):
            update.parse_market(quote("AAPL"),"ANT")

    def test_config_validation_and_one_source(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"config.json"
            with patch.object(update,"CONFIG",p):
                for bad in (-1,101,10.5,True,"70",None):
                    cfg=copy.deepcopy(CFG);cfg["news_mix"]["general"]=bad
                    p.write_text(json.dumps(cfg))
                    with self.assertRaises(ValueError):update.read_config()
                for mode in ("sum","missing","extra","duplicate","syntax"):
                    cfg=copy.deepcopy(CFG)
                    if mode=="sum":cfg["news_mix"]["general"]=44
                    if mode=="missing":del cfg["news_mix"]["sports"]
                    if mode=="extra":cfg["news_mix"]["unknown"]=0
                    if mode=="duplicate":cfg["watchlist"].append(cfg["watchlist"][0])
                    if mode=="syntax":cfg["watchlist"][0]="bad ticker!"
                    p.write_text(json.dumps(cfg))
                    with self.assertRaises(ValueError):update.read_config()
                cfg=copy.deepcopy(CFG);cfg["news_mix"]["general"]=30;cfg["news_mix"]["geopolitics"]=70
                p.write_text(json.dumps(cfg));self.assertEqual(update.read_config()["news_mix"],cfg["news_mix"])
        self.assertEqual(json.loads((ROOT/"public/data.json").read_text())["config"],CFG)
        self.assertNotIn('"ANT"', (ROOT/"public/app.js").read_text())
        self.assertNotIn('"ANT"', (ROOT/"update.py").read_text())

    def test_night_settings_validation(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/"config.json"
            with patch.object(update,"CONFIG",p):
                for key, values in (("night_start_hour",[-1,24,True,23.5,"23"]),
                                    ("night_end_hour",[-1,24,False,7.5,"7"]),
                                    ("night_brightness_percent",[0,4,101,True,20.5,"20"])):
                    for value in values:
                        cfg=copy.deepcopy(CFG);cfg[key]=value;p.write_text(json.dumps(cfg))
                        with self.assertRaises(ValueError):update.read_config()
                cfg=copy.deepcopy(CFG);cfg["night_start_hour"]=0;cfg["night_end_hour"]=0;cfg["night_brightness_percent"]=5
                p.write_text(json.dumps(cfg));self.assertEqual(update.read_config()["night_brightness_percent"],5)
                del cfg["night_brightness_percent"];p.write_text(json.dumps(cfg))
                self.assertEqual(update.read_config()["night_brightness_percent"],20)

    def test_morning_settings_and_header_placement(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"config.json"
            with patch.object(update,"CONFIG",p):
                for key in ("morning_start_hour","morning_end_hour"):
                    for value in (-1,24,True,6.5,"6"):
                        cfg=copy.deepcopy(CFG);cfg[key]=value;p.write_text(json.dumps(cfg))
                        with self.assertRaises(ValueError):update.read_config()
                cfg=copy.deepcopy(CFG);cfg["morning_start_hour"]=5;cfg["morning_end_hour"]=10
                p.write_text(json.dumps(cfg));self.assertEqual(update.read_config()["morning_start_hour"],5)
                del cfg["morning_start_hour"];del cfg["morning_end_hour"];p.write_text(json.dumps(cfg))
                settings=update.read_config()
                self.assertEqual((settings["morning_start_hour"],settings["morning_end_hour"]),(6,9))
        html=(ROOT/"public/index.html").read_text()
        self.assertLess(html.index('id="clock"'),html.index('id="greeting"'))
        self.assertLess(html.index('id="greeting"'),html.index('class="weather-block"'))
        self.assertLess(html.index('id="dashboard"'),html.index('id="greeting"'))
        self.assertLess(html.index('id="greeting"'),html.index('class="content"'))

    def test_holiday_configuration_and_asset(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"config.json"
            with patch.object(update,"CONFIG",p):
                cfg=copy.deepcopy(CFG)
                for bad in (None, {}, [{"date":"02-30","message":"Bad"}],
                            [{"date":"11:sun:0","message":"Bad"}],
                            [{"date":"easter+61","message":"Bad"}],
                            [{"date":"11-10","message":"  "}],
                            [{"date":"11-10","message":123}]):
                    cfg["holiday_greetings"]=bad;p.write_text(json.dumps(cfg))
                    with self.assertRaises(ValueError):update.read_config()
                valid=[{"date":"02-29","message":"Leap"},
                       {"date":"11:sun:2","message":"Head isadepäeva!"},
                       {"date":"11-10","message":"Head mardipäeva!"},
                       {"date":"easter-47","message":"Head vastlapäeva!"}]
                cfg["holiday_greetings"]=valid;p.write_text(json.dumps(cfg))
                self.assertEqual(update.read_config()["holiday_greetings"],valid)
                del cfg["holiday_greetings"];p.write_text(json.dumps(cfg))
                self.assertEqual(update.read_config()["holiday_greetings"],[])
        png=(ROOT/"public/sun.png").read_bytes()
        self.assertEqual(png[:8],b"\x89PNG\r\n\x1a\n")
        self.assertEqual((int.from_bytes(png[16:20],"big"),int.from_bytes(png[20:24],"big")),(18,18))
        snapshot=json.loads((ROOT/"public/data.json").read_text());snapshot["generated_at"]=T
        pages_state.validate(snapshot)

    def test_changed_watchlist_through_updater_and_display(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"config.json";out=Path(d)/"data.json"
            p.write_text(json.dumps(CFG));out.write_text((ROOT/"public/data.json").read_text())
            def get_json(url):
                symbol=unquote(url.split("/chart/")[1].split("?")[0])
                return quote("ANT" if symbol=="BADX" else symbol)
            with patch.object(update,"CONFIG",p),patch.object(update,"OUTPUT",out),patch.object(update,"get_json",side_effect=get_json),patch.object(update,"weather",return_value={"temperature":1,"observed_at":T}),patch.object(update,"news",return_value=[]):
                prior=update.refresh(force=True)
                cfg=copy.deepcopy(CFG);cfg["watchlist"][2]="GOODX";cfg["watchlist"][3]="BADX"
                p.write_text(json.dumps(cfg))
                new=update.refresh(force=True)
                self.assertEqual(list(new["markets"]),cfg["watchlist"])
                self.assertNotIn("ANT",new["markets"])
                self.assertEqual(new["markets"]["GOODX"]["value"]["provider_symbol"],"GOODX")
                self.assertIsNone(new["markets"]["BADX"]["value"])
                self.assertIsNone(new["markets"]["BADX"]["fetched_at"])
                self.assertIn("Provider did not confirm",new["markets"]["BADX"]["error"])
                self.assertEqual(new["markets"]["NVDA"]["value"],prior["markets"]["NVDA"]["value"])
                pages_state.validate(new)
                if shutil.which("node"):
                    subprocess.run(["node",str(ROOT/"tests/test_browser_logic.js"),str(out)],check=True)
                else:
                    print("Node unavailable: display test skipped")

    def test_legacy_state_and_candle_validation(self):
        r=update.empty_record()
        cfg=copy.deepcopy(CFG);del cfg["news_mix"]
        snapshot={"schema":1,"generated_at":T,"config":cfg,"markets":{s:copy.deepcopy(r) for s in cfg["watchlist"]},
                  "weather":copy.deepcopy(r),"news":{n:copy.deepcopy(r) for n in update.LEGACY_FEEDS}}
        snapshot["markets"]["ANT"]={"fetched_at":T,"attempted_at":T,"error":None,"value":update.parse_market(quote("ANT"),"ANT")}
        del snapshot["markets"]["ANT"]["value"]["candles"]
        pages_state.validate(snapshot)
        snapshot["markets"]["ANT"]["value"]["candles"]=[[T,100,99,90,101]]
        with self.assertRaises(ValueError):pages_state.validate(snapshot)
        snapshot["markets"]["ANT"]["value"]["candles"]=[[T,None,None,None,None]]
        pages_state.validate(snapshot)

    def test_stale_candle_retention(self):
        value=update.parse_market(quote("ANT"),"ANT")
        old={"value":value,"fetched_at":T,"attempted_at":T,"error":None}
        def fail():raise OSError("fixture offline")
        new=update.update_record(old,fail)
        self.assertEqual(new["value"]["candles"],value["candles"])
        self.assertEqual(new["fetched_at"],T)
        self.assertTrue(new["error"])


if __name__=="__main__":unittest.main()
