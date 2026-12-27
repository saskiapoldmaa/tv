"""Restore the last snapshot on a fresh Actions runner. No third-party packages."""
import json
import os
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

import update

ARTIFACT = "bedside-snapshot-v1"
WORKFLOW = "pages.yml"
MAX_BYTES = 2_000_000


def fetch_json(url, headers=None):
    with urlopen(Request(url, headers=headers or {}), timeout=20) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("State response too large")
    return json.loads(raw)


def api(path, **params):
    # Token is used only on the GitHub API, never sent to Pages or feed providers.
    url = os.environ["GITHUB_API_URL"].rstrip("/") + "/repos/" + os.environ["GITHUB_REPOSITORY"] + path
    if params:
        url += "?" + urlencode(params)
    return fetch_json(url, {"Authorization": "Bearer " + os.environ["GH_TOKEN"],
                            "Accept": "application/vnd.github+json"})


def find_artifact():
    """Find newest available state from the trusted default branch of this repo."""
    candidates = []
    page = 1
    while True:
        rows = api("/actions/artifacts", name=ARTIFACT, per_page=100, page=page)["artifacts"]
        for row in rows:
            run = row.get("workflow_run") or {}
            if (row.get("name") == ARTIFACT and row.get("expired") is False
                    and run.get("head_branch") == os.environ["DEFAULT_BRANCH"]
                    and str(run.get("head_repository_id")) == os.environ["GITHUB_REPOSITORY_ID"]
                    and str(run.get("repository_id")) == os.environ["GITHUB_REPOSITORY_ID"]):
                candidates.append(row)
        if len(rows) < 100:
            break
        page += 1
    # The listing order is not assumed. Include artifacts from failed deploys
    # and reruns; these may contain observations newer than the live page.
    return max(candidates, key=lambda a: (a["created_at"], a["id"]), default=None)


def previously_published():
    """A successful prior workflow means a missing public file is not initialization."""
    runs = api("/actions/workflows/" + WORKFLOW + "/runs",
               branch=os.environ["DEFAULT_BRANCH"], status="success", per_page=1)
    return bool(runs["workflow_runs"])


def validate(snapshot):
    """Reject a wrong/truncated snapshot rather than overwrite valid state."""
    if not isinstance(snapshot, dict) or snapshot.get("schema") != 1:
        raise ValueError("Unsupported snapshot schema")
    if not isinstance(snapshot.get("config"), dict) or not update.epoch(snapshot.get("generated_at")):
        raise ValueError("Snapshot missing generation timestamp or config")
    watchlist = snapshot["config"].get("watchlist")
    if not isinstance(watchlist, list) or any(not isinstance(s, str) for s in watchlist):
        raise ValueError("Invalid snapshot watchlist")
    markets, news = snapshot.get("markets"), snapshot.get("news")
    if not isinstance(markets, dict) or not isinstance(news, dict):
        raise ValueError("Snapshot missing markets/news")
    # Validate all records, including those whose provider failed.
    chosen = [(markets.get(s), "market", s) for s in watchlist]
    # Previous deployed v1 snapshots have only the four legacy feeds.
    # Absent new feeds are initialized by refresh; never require them for restore.
    if "news_mix" in snapshot["config"]:
        update.validate_mix(snapshot["config"]["news_mix"])
    if "holiday_greetings" in snapshot["config"]:
        update.validate_holidays(snapshot["config"]["holiday_greetings"])
    chosen += [(news.get(s), "news", s) for s in update.FEEDS
               if "news_mix" in snapshot["config"] or s in update.LEGACY_FEEDS or s in news]
    chosen.append((snapshot.get("weather"), "weather", None))
    for record, kind, key in chosen:
        if not isinstance(record, dict) or not {"value", "fetched_at", "attempted_at", "error"} <= record.keys():
            raise ValueError("Incomplete record")
        value = record["value"]
        if value is None:
            if record["fetched_at"] is not None:
                raise ValueError("Timestamp without reading")
            continue
        if not update.epoch(record["fetched_at"]):
            raise ValueError("Missing original fetch time")
        if kind == "news":
            if not isinstance(value, list) or any(not isinstance(item, dict) or
                    not update.epoch(item.get("published_at")) or not isinstance(item.get("title"), str)
                    or not isinstance(item.get("url"), str) or not isinstance(item.get("source"), str)
                    for item in value):
                raise ValueError("Invalid headline data")
        elif (not isinstance(value, dict) or not update.epoch(value.get("observed_at"))
              or not update.number(value.get("price" if kind == "market" else "temperature"))
              or (kind == "market" and value.get("provider_symbol") != key)):
            raise ValueError("Invalid observation")
        if kind == "market" and "candles" in value:
            bars = value["candles"]
            if not isinstance(bars, list) or len(bars) > 32:
                raise ValueError("Invalid candle history")
            previous = 0
            for bar in bars:
                if not isinstance(bar, list) or len(bar) != 5 or not update.epoch(bar[0]) or bar[0] <= previous:
                    raise ValueError("Invalid candle timestamp")
                previous = bar[0]
                o, h, l, c = bar[1:]
                if all(n is None for n in (o, h, l, c)):
                    continue
                if not all(update.number(n) for n in (o, h, l, c)) or not l <= min(o, c) <= max(o, c) <= h:
                    raise ValueError("Invalid OHLC values")
    # Reject NaN/Infinity anywhere.
    json.dumps(snapshot, allow_nan=False)
    return snapshot


def restore(artifact_path, pages_url):
    if artifact_path:
        snapshot = validate(json.loads(Path(artifact_path).read_text(encoding="utf-8")))
        update.write_snapshot(snapshot)
        return "artifact"
    # Long-term recovery after artifact expiry/deletion. No auth headers here.
    parts = urlsplit(pages_url)
    if parts.scheme != "https" or not parts.netloc or parts.query or parts.fragment:
        raise ValueError("Expected configured HTTPS Pages base URL")
    url = pages_url.rstrip("/") + "/data.json?" + urlencode({"restore": time.time_ns()})
    try:
        snapshot = validate(fetch_json(url, {"Cache-Control": "no-cache"}))
    except HTTPError as exc:
        if exc.code != 404 or previously_published():
            raise
        # Only an absent file AND no successful earlier workflow permits a blank start.
        # Leave the clean checkout's empty seed intact.
        return "first run"
    update.write_snapshot(snapshot)
    return "published snapshot"


def main():
    import sys
    if sys.argv[1:] == ["locate"]:
        found = find_artifact()
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            out.write("artifact_id=" + (str(found["id"]) if found else "") + "\n")
            out.write("run_id=" + (str(found["workflow_run"]["id"]) if found else "") + "\n")
        print("Prior state artifact found" if found else "No retained state artifact")
    elif sys.argv[1:] == ["restore"]:
        print("Restored:", restore(os.environ.get("PRIOR_STATE"), os.environ["PAGES_URL"]))
    elif sys.argv[1:] == ["verify"]:
        validate(json.loads(update.OUTPUT.read_text(encoding="utf-8")))
        print("Publishable snapshot validated")
    else:
        raise SystemExit("Usage: pages_state.py locate|restore|verify")


if __name__ == "__main__":
    main()
