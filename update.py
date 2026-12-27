"""Fetch real data and atomically publish public/data.json. Python 3.9+, no packages."""
import argparse
import calendar
import json
import math
import re
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / "config.json"
OUTPUT = ROOT / "public" / "data.json"
NAMES = {"^GSPC": "S&P 500", "^IXIC": "NASDAQ", "^DJI": "Dow Jones",
         "BTC-USD": "Bitcoin", "EURUSD=X": "EUR/USD"}
EDITION = {"hl": "en-US", "gl": "US", "ceid": "US:en"}
GOOGLE = "https://news.google.com/rss"
FEEDS = {
    "Top": GOOGLE + "?" + urlencode(EDITION),
    "World": GOOGLE + "/headlines/section/topic/WORLD?" + urlencode(EDITION),
    "Baltic": GOOGLE + "/search?" + urlencode(dict(EDITION, q="(Estonia OR Latvia OR Lithuania OR Baltic Sea) (Russia OR NATO OR security OR military OR sabotage) when:1d")),
    "Nordic": GOOGLE + "/search?" + urlencode(dict(EDITION, q="(Finland OR Sweden OR Norway OR Denmark OR Arctic) (Russia OR NATO OR security OR military OR sabotage) when:1d")),
}
# Google News topic sections; mixed Top/World feeds are also classified
# against these section headlines in the browser. All are fetched even at
# zero weight to identify overlaps in the mixed Top feed.
TOPICS = {"business": "BUSINESS", "technology": "TECHNOLOGY",
          "science": "SCIENCE", "health": "HEALTH",
          "entertainment": "ENTERTAINMENT", "sports": "SPORTS"}
for topic, section in TOPICS.items():
    FEEDS[topic] = GOOGLE + "/headlines/section/topic/" + section + "?" + urlencode(EDITION)
NEWS_CATEGORIES = ("general", "geopolitics", *TOPICS)
LEGACY_FEEDS = ("Top", "World", "Baltic", "Nordic")
DEFAULT = {"market_refresh_minutes": 15, "weather_refresh_minutes": 15,
           "news_refresh_minutes": 15, "night_start_hour": 23, "night_end_hour": 7, "night_brightness_percent": 20,
           "morning_start_hour": 6, "morning_end_hour": 9, "holiday_greetings": []}


def now():
    return int(time.time())


def validate_mix(mix):
    if (not isinstance(mix, dict) or set(mix) != set(NEWS_CATEGORIES)
            or any(type(v) is not int or not 0 <= v <= 100 for v in mix.values())
            or sum(mix.values()) != 100):
        raise ValueError("news_mix must contain every named category, integer percentages 0-100, totaling 100")


def validate_holidays(items):
    """Fixed local dates, nth weekday of a month, or offset from Western Easter."""
    if not isinstance(items, list) or len(items) > 80:
        raise ValueError("holiday_greetings must be a list of at most 80 entries")
    for item in items:
        if not isinstance(item, dict) or set(item) != {"date", "message"}:
            raise ValueError("Each holiday requires date and message")
        rule, message = item["date"], item["message"]
        if not isinstance(rule, str) or not isinstance(message, str) or not 1 <= len(message.strip()) <= 80 or any(ord(c) < 32 for c in message):
            raise ValueError("Holiday message must be 1–80 printable characters")
        fixed = re.fullmatch(r"(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])", rule)
        nth = re.fullmatch(r"(0[1-9]|1[0-2]):(sun|mon|tue|wed|thu|fri|sat):[1-5]", rule)
        easter = re.fullmatch(r"easter(?:([+-][0-9]{1,2}))?", rule)
        if fixed:
            month, day = map(int, fixed.groups())
            if day > calendar.monthrange(2000, month)[1]:
                raise ValueError("Impossible fixed holiday date: " + rule)
        elif nth:
            pass
        elif easter and abs(int(easter.group(1) or 0)) <= 60:
            pass
        else:
            raise ValueError("Invalid holiday date rule: " + rule)


def read_config():
    config = dict(DEFAULT, **json.loads(CONFIG.read_text(encoding="utf-8")))
    if not isinstance(config.get("watchlist"), list):
        raise ValueError("watchlist must be a JSON list")
    if any(not isinstance(s, str) for s in config["watchlist"]):
        raise ValueError("Each watchlist symbol must be a string")
    symbols = [s.strip().upper() for s in config["watchlist"]]
    if len(set(symbols)) != len(symbols):
        raise ValueError("Duplicate watchlist symbol")
    if len(symbols) > 12 or any(not re.fullmatch(r"[A-Z0-9.^=_/-]{1,24}", s) for s in symbols):
        raise ValueError("Use up to 12 valid Yahoo Finance symbols")
    config["watchlist"] = symbols
    validate_mix(config.get("news_mix"))
    validate_holidays(config["holiday_greetings"])
    for key in ("market_refresh_minutes", "weather_refresh_minutes", "news_refresh_minutes"):
        if not isinstance(config[key], int) or not 1 <= config[key] <= 1440:
            raise ValueError(key + " must be an integer from 1 to 1440")
    for key in ("night_start_hour", "night_end_hour", "morning_start_hour", "morning_end_hour"):
        if type(config[key]) is not int or not 0 <= config[key] <= 23:
            raise ValueError(key + " must be an integer from 0 to 23")
    brightness = config["night_brightness_percent"]
    if type(brightness) is not int or not 5 <= brightness <= 100:
        raise ValueError("night_brightness_percent must be a whole number from 5 to 100")
    return config


def get(url):
    request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BedsideDashboard/1.0)", "Accept": "*/*"})
    with urlopen(request, timeout=10) as response:
        data = response.read(3_000_001)
        if len(data) > 3_000_000:
            raise ValueError("Provider response too large")
        return data


def get_json(url):
    return json.loads(get(url))


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def epoch(value):
    return number(value) and 0 < value <= now() + 3600


def parse_market(payload, expected_symbol=None):
    result = payload["chart"]["result"][0]
    meta = result["meta"]
    resolved_symbol = meta.get("symbol")
    if expected_symbol is not None and resolved_symbol != expected_symbol:
        raise ValueError("Provider did not confirm requested symbol " + expected_symbol +
                         " (returned " + str(resolved_symbol) + ")")
    times = result.get("timestamp") or []
    quotes = (result.get("indicators") or {}).get("quote") or []
    quote_data = quotes[0] if quotes and isinstance(quotes[0], dict) else {}
    def series(field):
        values = quote_data.get(field)
        return values if isinstance(values, list) else []
    def at(field, index):
        values = series(field)
        return values[index] if index < len(values) else None
    closes = series("close")
    pairs = [(int(t), float(c)) for t, c in zip(times, closes) if epoch(t) and number(c)]
    # Keep a slot for each provider session; incomplete/invalid bars are
    # explicit gaps. Never fill O/H/L from close or from neighbouring bars.
    candles = {}
    for i, t in enumerate(times):
        if not epoch(t):
            continue
        o, h, l, c = (at(field, i) for field in ("open", "high", "low", "close"))
        if all(number(n) for n in (o, h, l, c)) and l <= min(o, c) <= max(o, c) <= h:
            candles[int(t)] = [int(t), float(o), float(h), float(l), float(c)]
        else:
            candles[int(t)] = [int(t), None, None, None, None]
    candles = [candles[t] for t in sorted(candles)][-32:]
    pairs.sort()
    zone_name = meta.get("exchangeTimezoneName")
    try:
        zone = ZoneInfo(zone_name)
    except Exception:
        zone = None

    def day(t):
        return datetime.fromtimestamp(t, zone).date()

    quote_time = meta.get("regularMarketTime")
    quote_price = meta.get("regularMarketPrice")
    if pairs:
        last_time, last_price = pairs[-1]
    elif epoch(quote_time) and number(quote_price):
        last_time, last_price = int(quote_time), float(quote_price)
    else:
        raise ValueError("No usable market quote or daily close")
    change = None
    # Compare the last daily observation to the preceding daily observation.
    # If quote metadata is newer, match the exchange-local trading date.
    if epoch(quote_time) and number(quote_price) and quote_time >= last_time and zone is not None:
        last_time, last_price = int(quote_time), float(quote_price)
        preceding = [c for t, c in pairs if day(t) < day(last_time)]
        if preceding and preceding[-1] != 0:
            change = 100 * (last_price / preceding[-1] - 1)
    elif len(pairs) > 1 and pairs[-2][1] != 0:
        change = 100 * (last_price / pairs[-2][1] - 1)
    return {"price": last_price, "change": change, "observed_at": last_time,
            "currency": str(meta.get("currency") or ""),
            "provider_symbol": resolved_symbol,
            "history": [c for _, c in pairs][-32:], "candles": candles}


def market(symbol):
    # The public Yahoo chart endpoint is unofficial and can rate-limit/block.
    # The second hostname is a best-effort fallback, not an independent source.
    failures = []
    path = "/v8/finance/chart/" + quote(symbol, safe="") + "?range=1mo&interval=1d"
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            return parse_market(get_json("https://" + host + path), symbol)
        except Exception as exc:
            failures.append(type(exc).__name__ + ": " + str(exc)[:100])
    raise ValueError("; ".join(failures))


def weather():
    params = {"latitude": 59.437, "longitude": 24.7536,
              "current": "temperature_2m,apparent_temperature,weather_code",
              "daily": "temperature_2m_max,temperature_2m_min",
              "timezone": "Europe/Tallinn", "timeformat": "unixtime",
              "forecast_days": 1}
    obj = get_json("https://api.open-meteo.com/v1/forecast?" + urlencode(params))
    c, d = obj["current"], obj["daily"]
    if not number(c["temperature_2m"]) or not epoch(c["time"]):
        raise ValueError("Missing weather observation")
    data = {"temperature": c["temperature_2m"], "observed_at": c["time"]}
    for key, val in (("feels", c.get("apparent_temperature")),
                     ("code", c.get("weather_code")),
                     ("high", d.get("temperature_2m_max", [None])[0]),
                     ("low", d.get("temperature_2m_min", [None])[0])):
        data[key] = val if number(val) else None
    return data


def news(url):
    root = ET.fromstring(get(url))
    if root.tag != "rss" or root.find("channel") is None:
        raise ValueError("Invalid RSS feed")
    output = []
    for item in root.findall("./channel/item"):
        title = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "Google News").strip()
        link = (item.findtext("link") or "").strip()
        try:
            date = parsedate_to_datetime(item.findtext("pubDate"))
            if date.tzinfo is None:
                date = date.replace(tzinfo=timezone.utc)
            published = int(date.timestamp())
        except (ValueError, TypeError, OverflowError):
            continue
        if not title or len(title) > 1500 or urlparse(link).scheme not in ("https", "http"):
            continue
        if not 0 <= now() - published < 86400:
            continue
        if title.endswith(" - " + source):
            title = title[:-(len(source) + 3)]
        output.append({"title": title, "source": source[:100], "url": link,
                       "published_at": published})
        if len(output) == 25:
            break
    return output


def empty_record():
    return {"fetched_at": None, "attempted_at": None, "error": "Not fetched yet", "value": None}


def update_record(old, func):
    record = dict(old or empty_record())
    record["attempted_at"] = now()
    try:
        record["value"] = func()
        record["fetched_at"] = now()
        record["error"] = None
    except Exception as exc:
        record["error"] = type(exc).__name__ + ": " + str(exc)[:240]
    return record


def due(record, minutes):
    last = (record or {}).get("attempted_at")
    return not last or now() - last >= minutes * 60


def load_snapshot():
    try:
        snapshot = json.loads(OUTPUT.read_text(encoding="utf-8"))
        return snapshot if snapshot.get("schema") == 1 else {}
    except (OSError, ValueError, AttributeError):
        return {}


def write_snapshot(data):
    temp = OUTPUT.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), encoding="utf-8")
    temp.replace(OUTPUT)


def refresh(force=False):
    cfg = read_config()
    previous = load_snapshot()
    result = {"schema": 1, "generated_at": now(), "config": cfg,
              "markets": {}, "weather": previous.get("weather") or empty_record(), "news": {}}
    tasks = []
    for symbol in cfg["watchlist"]:
        old = (previous.get("markets") or {}).get(symbol) or empty_record()
        if old.get("value") is not None and old["value"].get("provider_symbol") != symbol:
            old = empty_record()
        result["markets"][symbol] = old
        if force or due(old, cfg["market_refresh_minutes"]):
            tasks.append(("markets", symbol, old, lambda symbol=symbol: market(symbol)))
    if force or due(result["weather"], cfg["weather_refresh_minutes"]):
        tasks.append(("weather", None, result["weather"], weather))
    for category, url in FEEDS.items():
        old = (previous.get("news") or {}).get(category) or empty_record()
        result["news"][category] = old
        if force or due(old, cfg["news_refresh_minutes"]):
            tasks.append(("news", category, old, lambda url=url: news(url)))
    if not tasks and previous.get("config") == cfg:
        return None
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(update_record, old, fn) for _, _, old, fn in tasks]
        for (section, key, _, _), job in zip(tasks, jobs):
            record = job.result()
            if key is None:
                result[section] = record
            else:
                result[section][key] = record
            print(section, key or "", "OK" if not record["error"] else record["error"], flush=True)
    result["generated_at"] = now()
    write_snapshot(result)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish", action="store_true", help="Return success after writing a valid snapshot, even if every feed failed")
    parser.add_argument("--watch", action="store_true", help="Keep refreshing until Ctrl+C")
    args = parser.parse_args()
    if args.publish and args.watch:
        parser.error("--publish and --watch are mutually exclusive")
    if not args.watch:
        snapshot = refresh(force=True)
        if not args.publish and snapshot and all(r["error"] for r in [snapshot["weather"]] + list(snapshot["markets"].values()) + list(snapshot["news"].values())):
            raise SystemExit("All providers failed. Output retains any previous observations.")
        return
    try:
        while True:
            try:
                refresh()
            except Exception as exc:
                print("Refresh failed:", exc, flush=True)
            time.sleep(15)
    except KeyboardInterrupt:
        print("Stopped")


if __name__ == "__main__":
    main()
