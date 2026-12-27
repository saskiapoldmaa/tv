BEDSIDE TV DASHBOARD
GitHub Pages: https://saskiapoldmaa.github.io/tv/

EDITING AND PUBLISHING
Edit config.json for the watchlist, news mix, greeting and dim hours. See below. Relevant commits to main trigger the Pages workflow. Scheduled refreshes are best effort and may be delayed; check Actions for the latest run. The browser polls the published snapshot every 30 seconds. Reload the page to pick up changed page files.

LOCAL PREVIEW
In a separate copy, run python3 update.py to fetch a snapshot, then python3 -m http.server 8000 --bind 127.0.0.1 --directory public and open http://127.0.0.1:8000. Stop the server with Ctrl+C. Do not commit locally fetched public/data.json; the workflow manages the published snapshot.

EDITING STOCKS AND NEWS — ONE FILE: config.json
1. In the TV repository on GitHub, open config.json, click Edit (pencil).
2. Change the ordered "watchlist" array. Keep double quotes and commas.
   Defaults: ^GSPC, NVDA, ANT, AAPL, MSFT, INTC, BTC-USD, EURUSD=X.
   Example: replace "ANT" with "GOOGL" (an illustration, not a recommendation).
   Use Yahoo Finance symbol syntax. Case is normalized to uppercase; duplicates,
   non-string entries, invalid characters and more than 12 symbols are rejected.
   Eight stocks are recommended for the TV layout.
3. To adjust news, edit "news_mix" percentages in the same file.
4. Commit to the default branch (or merge an approved PR). Relevant pushes
   trigger Actions; the existing 15-minute schedule is a fallback. The date
   of successful deployment and browser's 30-second polling determine when
   the screen changes. Manual run: Actions > Refresh and publish bedside
   dashboard > Run workflow on the default branch. Check green job status.
   If the configuration JSON is invalid, the workflow fails before publishing
   and the previous site remains intact. Correct config.json and commit again.
   If Yahoo cannot resolve a syntactically valid new symbol, it shows
   Unavailable (no old symbol's quote, no substitute or invented values).
   A previously successful same-symbol quote survives a provider outage
   with its original timestamps and underlying freshness status. Removing a symbol removes
   its row and its carried state from the new snapshot.
Browser displays the order from the generated snapshot, not a hardcoded
watchlist. The seed is a generated copy of config.json, not an edit target.

NEWS MIX — ACTUAL SELECTION
The defaults are general 43%, geopolitics 57%, every other category 0%:
this approximates the earlier three Top and four world/regional slots
(2 World, 1 Baltic, 1 Nordic). Additional dedicated categories had no
reserved slots previously. The zero filter also changes incidental mixed
Top articles that are now classified into disabled categories.
Available keys, all required:
  general       Google News Top (unclassified mixed stories)
  geopolitics   World, Baltic and Nordic security RSS, and matching Top
  business      Google News BUSINESS
  technology    Google News TECHNOLOGY
  science       Google News SCIENCE
  health        Google News HEALTH
  entertainment Google News ENTERTAINMENT
  sports        Google News SPORTS
Each weight must be a whole number 0–100; all eight must add to exactly 100.
Example ONLY: general 0, geopolitics 70, technology 30, all other keys 0.
Seven available headline slots are multiplied by percentages. Whole parts
are assigned first, then spare slots to largest fractional remainders;
ties use the category order above. The example yields 5 geo and 2 tech.
Selection alternates enabled categories, preserves RSS source order and
prioritizes World, Baltic, Nordic, World for geopolitics. Duplicate/near-
duplicate titles and items older than 24h are excluded. If a topic has
insufficient unique eligible articles, remaining slots go to positive-weight
categories with the largest weighted deficit; if none remain, fewer than
seven are shown. No articles assigned to a zero-weight category are selected.
All ten RSS feeds are retrieved (even zero-weight dedicated feeds), because
topic membership/title overlap helps classify mixed Top/World headlines.
Fixed priority resolves overlaps: entertainment, sports, technology, science,
health, business, then geo (World/regional membership or keyword), then
general; simple keyword matching supplements feed membership. Google News
does not provide a reliable, exclusive topic for all articles. Mixed feeds
and ambiguous headlines can be misclassified; 0% excludes the assigned
category, not a guaranteed semantic block on every entertainment-related
story. This is transparent rule-based selection, not AI or X engagement.
Up to 25 recent items per feed are considered. Extremely oversized (>1500
characters) or invalid RSS titles are excluded, not silently shortened.

CLOCK, WEATHER, MARKETS AND SCREEN
Tallinn 24-hour clock; current EU daylight-saving rules; device clock must
be correct. Open-Meteo Tallinn weather (fixed city-centre coordinates).
Very dim night mode 23:00–07:00 in the TV browser's LOCAL timezone; the
displayed clock remains Tallinn time. The default is 20% dashboard opacity
over pure black, to minimize emitted light. At 07:00 normal daytime colors
return. Updates do not need a new data fetch (checked every second).
Edit config.json: night_start_hour and night_end_hour are integers 0–23
(equal disables dimming); night_brightness_percent is an integer 5–100
(default 20; lower is darker, 100 uses normal content brightness over black).
If brightness is missing in an older snapshot, 20 is used as fallback.
The value is CSS opacity, not a measured luminance or hardware backlight
control. Check the TV's timezone and actual panel brightness; LCD backlight
may remain on. Very dim small text may be difficult to read at a distance;
raise the setting if necessary.
Good morning!: appears in the header between the clock and weather from
06:00 inclusive until 09:00 exclusive in the TV browser's local time.
Edit morning_start_hour and morning_end_hour in config.json (integer hours
0–23; equal disables; midnight-wrapping intervals also supported). The
greeting stays inside the dimmed dashboard: by default 06:00–07:00 is dim,
07:00–09:00 normal. It is hidden outside the interval, not an overlay.
Header and full news pagination are re-measured at the transitions.

HOLIDAY GREETINGS — config.json / holiday_greetings
During the same device-local morning interval, the holiday message REPLACES
Good morning! (and its small, locally served 18x18 pixel sun). Non-holidays
retain the English greeting and sun. All messages remain inside the dimming
layer. Each matching message is shown for 15 seconds, in config order, with
exact duplicate greetings collapsed. E.g., 10 November 2030 alternates
Head isadepäeva! and Head mardipäeva! at 06:00:00 and 06:00:15. Header fit
is remeasured when the text changes. No holiday message outside the interval.

Edit this list in config.json via GitHub's pencil/Edit and commit. Each entry
has exactly two keys, "date" and "message". Formats:
  MM-DD       fixed date (e.g. 11-10); 02-29 only matches leap years.
  MM:sun:2    second Sunday of given month; sun through sat, 1 through 5.
  easter      Gregorian Western Easter Sunday (calculated each year).
  easter-47   47 calendar days before Easter (Shrove Tuesday).
  easter+49   49 calendar days after Easter (Pentecost).
Offsets are limited to +/-60. Messages 1–80 characters; maximum 80 entries.
Remove an entry to disable it, or use [] to disable all holiday messages.
Prefer short wording to fit the TV. Invalid settings fail before publication.
The existing push trigger refreshes config; the browser polls every 30s.
A legacy snapshot without this list continues to show the ordinary greeting.

Default entries (20 dates, including the national day and 11 public
holidays, plus selected national and traditional observances):
  11:sun:2    Head isadepäeva!
  05:sun:2    Head emadepäeva!
  01-01       Head uut aastat!
  02-24       Head vabariigi aastapäeva!
  easter-2    Rahulikku suurt reedet!
  easter      Häid lihavõttepühi!
  05-01       Head kevadpüha!
  easter+49   Häid nelipühi!
  06-23       Head võidupüha!
  06-24       Head jaanipäeva!
  08-20       Head taasiseseisvumispäeva!
  12-24       Rahulikku jõululaupäeva!
  12-25       Häid jõule!
  12-26       Häid jõule!
  11-10       Head mardipäeva!
  11-25       Head kadripäeva!
  easter-47   Head vastlapäeva!
  03-14       Head emakeelepäeva!
  06-04       Head Eesti lipu päeva!
  09:sun:2    Head vanavanemate päeva!

Sources for date rules and Estonian spelling (phrasing composed for this
dashboard, not official quotations):
- State Chancellery, public holidays:
  https://www.riigikantselei.ee/riiklikud-sumbolid-preemiad-ja-tahtpaevad/puhad-ja-tahtpaevad/riigipuhad
- State Chancellery, national observances:
  https://www.riigikantselei.ee/riiklikud-sumbolid-preemiad-ja-tahtpaevad/puhad-ja-tahtpaevad/riiklikud-tahtpaevad
- Father's Day (second Sunday of November):
  https://riigikantselei.ee/uudised/isadepaeval-heiskame-eesti-lipud
- Estonian Literary Museum folklore calendar BERTA:
  https://folklore.ee/Berta/tahtpaev-mardipaev.php
  https://folklore.ee/Berta/tahtpaev-kadripaev.php
  https://folklore.ee/Berta/tahtpaev-vastlapaev.php
- US Naval Observatory Gregorian Easter algorithm:
  https://aa.usno.navy.mil/faq/easter
- Easter offsets: https://www.timeanddate.com/calendar/determining-easter-date.html
- Institute of the Estonian Language, holiday spelling:
  https://eki.ee/teatmik/keelenouvakk/kuidas-kirjutada-puhasid/

TIMEZONE AND DST
The visible Tallinn clock is unchanged. It computes UTC+2 in winter
and UTC+3 in summer, with transitions at 01:00 UTC on the last Sundays
in March and October under the current EU rules. That algorithm needs
updating if legislation changes. The actual instant relies on the TV's
accurate system time. Greeting dates/hours and night dimming independently
use native device-local Date fields (not a fixed offset or Tallinn time).
Set the TV to automatic date/time, correct local timezone and automatic
DST if available (Europe/Tallinn for an Estonian TV). The local schedules
follow the TV's timezone database; incorrect settings or obsolete DST
rules can produce incorrect local greetings/dimming. In 2027 Easter
Sunday falls on Tallinn's spring time-change day; this is handled.
No timezone API, browser Intl feature or network clock required.


Yahoo Finance daily OHLC from range=1mo&interval=1d. Green/red/neutral
candles indicate close above/below/equal open; high/low draw the wick.
Incomplete/inconsistent/nonfinite OHLC sessions are left blank and labeled
OHLC gaps. If no complete candle exists, including a legacy close-only
snapshot, No OHLC appears; no fabricated candles or close-to-OHLC conversion.
A real price may still display independently. A provider failure carries the
same symbol's last successful candles and observation/fetch times. A valid
new quote with missing OHLC shows gaps rather than guessing old prices.
Price percentage is versus preceding available session close where calculable.
Stock quote timestamps remain in the data but are not shown in rows; expired fetches or failures
are STALE. The usual refresh age threshold is ~31 minutes; weather observation
older than 45 minutes is also stale. Headlines expire after 24 hours even if
the feed is unavailable. No zero substitute values.
The compact measured layout uses four density tiers and full-text news
pagination (15 seconds per page) when all seven headlines will not fit.
Very long titles may be continued on separate pages; links preserve the
original full title. At 1920x900 and 1280x720, the intended result is all
eight market rows plus the news portion, no scrolling. 960x540 and 640x360
have denser layouts. No hidden overflow; extremely small or unusual
viewports/large accessibility zoom may need scrolling as a last resort.
Actual browser measurements remain unverified; the Node tests use mock
geometry. Press Start 2P is self-hosted for clock/headings; readable body
fonts use system monospace and Arial. Source: Google's fonts repository,
ofl/pressstart2p/PressStart2P-Regular.ttf and OFL.txt, included unmodified.
The font is SIL Open Font License 1.1; the license file accompanies it.
No external Google Fonts request at TV runtime. System fallback if loading
fails or the browser cannot use TTF.
To review viewport: leave DevTools undocked, set zoom to 100%, check
Chrome console (read-only):
  ({viewport:[innerWidth,innerHeight],
    page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
    rows:document.querySelectorAll('.market-row').length,
    footerBottom:document.querySelector('.footer').getBoundingClientRect().bottom})
At top scroll position: rows=8; page height <= innerHeight; footer bottom
<= innerHeight. Watch a complete rotation cycle to confirm every headline
is displayed; test 1280x720 and 1920x900 CSS viewports where possible.
The user's actual TV dimensions and browser remain unknown.

WORKFLOW & STATE
UTC cron minute 7,22,37,52; manual dispatch; pushes to config.json, update.py,
pages_state.py, public/** or this workflow file. Job condition checks the
repository's actual default branch; pushes on other branches can create a
skipped workflow. Per-ref concurrency: one active run, do not cancel it;
GitHub can replace a pending run. No push loops: actions never commit.
No added secrets/personal tokens; checkout doesn't persist credentials.
Refresh job contents:read, actions:read, pages:read. Deploy job pages:write,
id-token:write. No permissions granted globally. Uses official GitHub actions.
Previously retained snapshot artifact name remains bedside-snapshot-v1,
schema remains 1 (additive candles, news_mix and new feeds). The validator
accepts legacy snapshots; new refresh initializes the extra news feeds.
Fresh runner locates newest eligible artifact from its own default branch;
fallback is published HTTPS data.json if no retained artifact. No credentials
sent to the public site. 404 plus no prior successful workflow permits
initial empty start; other recovery errors abort rather than wipe state.
Snapshot saved before deploy; total feed failure publishes stale/unavailable
values with original timestamps. Artifact retention 7 days; public JSON
provides longer backup. If both are lost there is no guaranteed recovery.
Do not run old workflow commits to update the site; dispatch current default
branch. Keep offline backup if absolute data retention matters.
GitHub schedule can delay/drop jobs; public repo schedule may disable after
60 days inactivity. At 96 scheduled runs/day, 8 stocks + weather + 10 RSS
feeds = ~1,824 normal requests/day; Yahoo hostname retry can add up to 768.
Plus manual/push runs. Public standard hosted runners are normally free;
private quotas/charges and Pages bandwidth/build limits apply. The small
static site and 7-day backups still consume storage and bandwidth.
Only public/ is deployed: HTML, CSS, JS, font/license and data.json
(watchlist, news settings, market quotes/history/OHLC, weather, headlines,
links, timestamps, errors). Public source repos and accessible Actions logs/
artifacts expose their contents separately. No personal holdings/credentials.
Review provider redistribution terms before publishing; unofficial Yahoo
endpoint, Google News RSS and Open-Meteo can block/throttle or change.
No external TV data requests or CORS proxies; updater is the sole publisher.
Older TVs may have TLS/Canvas/JS or font compatibility issues; Mac HDMI is
an alternative. 

TESTS
python3 -m unittest discover -s tests -v
node tests/test_browser_logic.js   (optional already-installed Node)
Synthetic fixtures are never shipped as public readings. See TEST_REPORT.txt
for actual results and limitations, including the blocked live feed attempt.
