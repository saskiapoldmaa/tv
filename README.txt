TV BEDSIDE DASHBOARD — isolated GitHub Pages deployment candidate
NOT DEPLOYED. Original Streamlit app and earlier static ZIP are unchanged.

WHAT IS INCLUDED
  public/index.html    Static dashboard page.
  public/style.css     Dark, TV-oriented layout and dimming colours.
  public/app.js        ES5 JavaScript, XMLHttpRequest, local clock and charts.
  public/data.json     Initially blank (unavailable), populated by update.py.
  config.json          Edit watchlist and refresh/night schedule here.
  update.py            Standard-library Python 3.9+ snapshot publisher.
  pages_state.py       Cross-run snapshot recovery (standard library).
  .github/workflows/pages.yml  Scheduled/manual refresh and Pages publishing.
  tests/               Offline tests; synthetic fixtures never published.
  TEST_REPORT.txt      Local verification results and known gaps.

No Python packages, framework, WebSocket, or API credentials are required.
Older TV browser needs JavaScript (ES5), JSON, XMLHttpRequest, CSS tables,
and preferably canvas for the optional sparklines. No modern JS build step.

MANUAL MAC TEST (Python 3.9.6 or newer)
1. Extract the ZIP, open Terminal, cd to the tv_dashboard_pages directory.
2. Fetch real data once:
     python3 update.py
   This prints per-provider success or failure. data.json is generated even
   when every provider fails, preserving previously successful observations.
3. Start a local server (a second Terminal can run the updater later):
     python3 -m http.server 8000 --bind 127.0.0.1 --directory public
4. Open http://127.0.0.1:8000 in the Mac browser, move it onto the TV, and
   enter fullscreen (Control+Command+F). The Mac must remain awake.
5. To keep data refreshing without restarting the server, in the dashboard
   directory in a separate Terminal:
     python3 update.py --watch
   Stop each process with Ctrl+C. Nothing is configured to auto-start.
   Open the page through HTTP, not by double-clicking index.html (file://
   may block XMLHttpRequest). If port 8000 is busy, choose another port.

TV'S OWN BROWSER (instead of HDMI)
The localhost URL only works on the computer hosting the files. If you
choose to access from a separate TV on a trusted private LAN, use your
existing trusted LAN web hosting arrangement; the TV must be able to reach
that server. A local Python test server can bind to the Mac's LAN IP instead
of localhost, but do not expose it to the public internet. No firewall or
permissions changes are required for the HDMI test, and none are included.

GITHUB PAGES SETUP — FUTURE MANUAL STEPS ONLY
Review the source and data-provider terms before enabling anything.
1. If you later choose to publish, use a new dedicated GitHub.com repository
   (not the original dashboard repo). GitHub Free supports Pages on public
   repositories; private repository Pages availability depends on plan.
2. Copy the contents of tv_dashboard_pages/ into its root, including the
   hidden .github directory. Commit the EMPTY public/data.json seed, not
   the locally refreshed snapshot. Do not commit any secrets.
3. In repository Settings > Pages, select GitHub Actions as the source.
   Ensure Actions are allowed and the github-pages environment allows the
   default branch to deploy. The workflow cannot enable Pages itself.
4. In Actions, select "Refresh and publish bedside dashboard", then Run
   workflow on the default branch. After reviewing the result, open the
   Pages URL displayed in the deployment job. Cron runs need no PC online.
   Do not rerun old commits to update the site; dispatch the current default
   branch instead. Do not use this workflow alongside competing Pages jobs.

The workflow schedules at minute 7, 22, 37 and 52 UTC, off the top of the
hour. Manual dispatch is also supported. It force-refreshes all feeds once
per run; all three UI refresh expectations are 15 minutes. No autonomous
GitHub changes were made in preparing this bundle. Code uses official
actions with major-version tags; review and optionally pin reviewed commit
SHAs if your supply-chain policy requires immutable versions.

STATE AND FAILURE HANDLING
- Entire workflow is serialized; pending runs may be coalesced by Actions.
  A fresh runner locates the newest non-expired bedside-snapshot-v1
  artifact from its own repository's default branch (reserve that artifact
  name for this workflow). It downloads the JSON via the official action,
  validates it, and places it into public/data.json before fetching.
- If none exists, it fetches the already-published /data.json from the
  configured public HTTPS Pages URL, with a cache-busting query. A 404 and
  no earlier successful workflow permits first-run with the shipped empty
  seed. Other failures or corrupt/incompatible data fail closed: no publish.
  The existing site remains up and its readings age into stale.
- Each provider/stock is independent: successful observations replace old
  readings. On failure, attempted_at and error change, but value, fetched_at,
  observed_at and article published_at remain exactly as before.
- The --publish option exits normally after a valid snapshot is written,
  even if every provider fails, so an outage is visible as stale/unavailable
  instead of preventing publication. Infrastructure or state errors still
  fail the job. A first run with total feed failure publishes no invented values.
- Backup state is saved BEFORE site packaging and deployment. A failed
  deployment therefore does not discard newly fetched readings. State
  artifacts expire after seven days (subject to repository policy); the
  public JSON is the longer-lived backup. No commits, writable contents
  permission, personal tokens, secrets or databases. The temporary built-in
  GitHub token reads repository/Actions/Pages metadata; checkout does not
  persist credentials. Only deploy job has pages:write and id-token:write.
- If an artifact download/validation fails, the job aborts rather than
  silently rolling state back. A failed run can be retried manually.
  If both artifact and public JSON are lost, there is no guaranteed recovery;
  restore a previously downloaded valid snapshot manually before proceeding.
  If no successful deployment ever occurred and artifacts were deleted or
  expired, a missing public snapshot is indistinguishable from first use.
  Public fallback can also lag during Pages/CDN propagation. Keep an offline
  backup of data.json if absolute retention matters.
- For a public Pages site, public/ is the ONLY uploaded site tree: HTML,
  CSS, JavaScript and data.json (watchlist, settings, quote values/history/
  timestamps, weather, headlines/links, and error status). Everything in
  a PUBLIC source repository is separately visible, including workflow,
  config and test code; Actions logs and artifacts can also be accessible
  to people with repository read access. Do not add personal holdings,
  account identifiers, home locations, or credentials. This is a watchlist,
  not a record of holdings. No public RSS or market data redistribution
  license is implied: check Yahoo, news publishers and Open-Meteo terms
  before publishing; no market-data SLA or legal permission is guaranteed.
- No CORS proxies: the browser polls same-origin data.json every 30 seconds
  with a cache-busting query. Only the runner accesses data providers.
  Older TVs may not support modern TLS; HDMI via Mac works independently.

SCHEDULE AND USAGE LIMITS
96 scheduled runs/day, ~2,880 per 30 days, two jobs per run. Even 1 minute
per job is ~5,760 runner-minutes/month if all runs occur. Standard hosted
runners are free for public repositories; private quotas and paid usage
depend on plan. Check billing and storage before enabling. At most 96 x
(8 Yahoo requests normally, up to 16 with hostname fallback + 1 weather +
4 RSS) = 1,248 normally, up to 2,016 feed requests/day, before manual runs.
The 7-day snapshot retention yields up to ~672 small state artifacts, plus
Pages artifacts. Actual size/runner time depends on responses and queues.
GitHub Pages published site limit 1 GB, soft bandwidth cap 100 GB/month;
the 10-build/hour soft limit does not apply to custom Actions publishing.
GitHub can delay/drop scheduled runs, and inactive public repositories'
schedules can be disabled after 60 days. This is not a guaranteed
15-minute polling service. One 30-second browser polling session makes
2,880 JSON requests/day; watch bandwidth and adjust the polling interval
if necessary. Current stale threshold is ~31 minutes from last successful
fetch; weather is stale also if observation is older than 45 minutes.
Official references (review latest limits):
https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
https://docs.github.com/en/actions/concepts/billing-and-usage
https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
https://docs.github.com/en/rest/actions/artifacts

LOCAL TV VIEWPORT CHECK
The candidate uses a compact monospace layout and two inline-block headline
columns at desktop widths, with no fixed height or overflow masking.
At narrow widths it switches to one headline column; small viewports or
exceptionally long headlines can scroll instead of being silently clipped.
Target: 1920x900 CSS pixels (Chrome content viewport, not screen resolution).
At 100% Chrome zoom, run the local server, load data and maximize. In
DevTools Console run the following (read-only layout measurement):
  ({ viewport: [innerWidth, innerHeight],
     page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
     rows: document.querySelectorAll('.market-row').length,
     headlines: document.querySelectorAll('.headline').length,
     bottom: document.querySelector('.footer').getBoundingClientRect().bottom })
At scroll position zero, rows should be 8, page height <= innerHeight and
footer bottom <= innerHeight for typical seven-headline snapshots.
Test normal and stale readings. Keep DevTools undocked to avoid shrinking
the viewport. If unusual long headlines exceed the available height, the
page stays scrollable. No real browser render was available in preparation;
this is a local verification step, not a claimed measured result.

DATA SOURCES AND ACCURACY
- Markets: Yahoo Finance's unofficial chart endpoints (query1 and query2).
  No API key, no guaranteed availability, may be throttled or blocked.
  Daily closes for one month, latest available regular-market observation,
  and percentage change versus the preceding daily close when available.
  Prices are in the source currency, not necessarily USD. Market observation
  timestamps are shown in Tallinn time; "Old quote" after 36 hours can also
  mean a weekend/holiday. An older daily bar can be timestamped at its session
  opening, not its execution time. This is not a real-time trading terminal.
  For reliable contractual production market data, replace the market()
  adapter with a licensed provider you have access to; check data terms
  before redistributing publicly. No provider credentials are included.
- Tallinn weather: Open-Meteo, fixed city-centre coordinates (59.437,24.7536).
  Modelled conditions, feels-like, daily high/low; refreshed every 15 min.
- News: public Google News RSS (top, world, Baltic and Nordic security
  search feeds, US-English edition). Up to seven articles, past 24 hours,
  preserving feed order with simple title deduplication and regional slots.
  Not a measure of X engagement. External articles are opened only if clicked.
- Each source has separate attempted/fetched timestamps and error status.
  Failed requests retain previous real values, marked stale immediately;
  data also ages into stale when its fetch is too old. Headlines older
  than 24h are never displayed, even when cached. If no actual observation
  exists, unavailable is displayed instead. An unavailable quote is never 0.
  The shipped data.json intentionally contains no sample market/weather/news
  data. All example fixtures in the tests are synthetic and isolated.

SETTINGS
Default watchlist, matching the user-confirmed original main/watchlist.json:
^GSPC, NVDA, ANT, AAPL, MSFT, INTC, BTC-USD, EURUSD=X.
ANT is retained literally; no proxy symbol is substituted if Yahoo cannot resolve it.
Each quote response must confirm the exact requested symbol.
Edit the JSON watchlist (up to 12 Yahoo-style tickers); the updater rereads
settings every cycle. For a quick change run update.py once. Night hours
are Tallinn time (22:00 to 07:00 by default); equal hours disable dimming.
Dimming changes screen colours, not the TV's physical backlight setting.
Tallinn clock relies on the device's correct system clock and current EU
DST rules (last Sundays of March and October), implemented without Intl
for old TVs. If DST law changes, this fallback algorithm must be updated.

OFFLINE TESTS (no network or extra dependencies)
  python3 -m unittest discover -s tests -v
Optional JavaScript logic test (if Node.js is already available):
  node tests/test_browser_logic.js
Tests use synthetic responses in isolation. A real browser render, real
service retrieval and old TV models are not verified by these tests.
