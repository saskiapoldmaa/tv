/* ES5 only. No framework, WebSocket, fetch(), external scripts or browser API keys. */
(function () {
  "use strict";
  var snapshot = null, transportError = false, loading = false;
  var defaults = {watchlist: [],
    market_refresh_minutes: 15, weather_refresh_minutes: 15, news_refresh_minutes: 15,
    night_start_hour: 23, night_end_hour: 7, night_brightness_percent: 20,
    morning_start_hour: 6, morning_end_hour: 9};
  var names = {"^GSPC":"S&P 500", "^IXIC":"NASDAQ", "^DJI":"Dow Jones", "BTC-USD":"Bitcoin", "EURUSD=X":"EUR/USD"};
  var days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  function id(name) { return document.getElementById(name); }
  function text(node, value) {
    if ("textContent" in node) { node.textContent = value; }
    else { node.innerText = value; }
  }
  function el(tag, className, value) {
    var element = document.createElement(tag);
    if (className) { element.className = className; }
    if (typeof value !== "undefined") { text(element, value); }
    return element;
  }
  function clear(node) { while (node.firstChild) { node.removeChild(node.firstChild); } }
  function finite(n) { return typeof n === "number" && isFinite(n); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function seconds() { return new Date().getTime() / 1000; }
  function config() { return snapshot && snapshot.config || defaults; }

  /* Current EU daylight-saving schedule; fallback independent of Intl and TV timezone. */
  function tallinn(ms) {
    var utc = new Date(ms), y = utc.getUTCFullYear();
    var march = new Date(Date.UTC(y, 2, 31, 1)), october = new Date(Date.UTC(y, 9, 31, 1));
    var start = march.getTime() - march.getUTCDay() * 86400000;
    var end = october.getTime() - october.getUTCDay() * 86400000;
    return new Date(ms + (ms >= start && ms < end ? 3 : 2) * 3600000);
  }
  /* Gregorian Easter: J.-M. Oudin integer algorithm, US Naval Observatory.
     Use UTC for calendar arithmetic only, after extracting TV-local date. */
  function easterUTC(y) {
    function q(n) { return n < 0 ? Math.ceil(n) : Math.floor(n); }
    var c = q(y/100), n = y%19, k = q((c-17)/25);
    var i = c-q(c/4)-q((c-k)/3)+19*n+15;
    i = i%30;
    i -= q(i/28)*(1-q(i/28)*q(29/(i+1))*q((21-n)/11));
    var j = (y+q(y/4)+i+2-c+q(c/4))%7, l = i-j;
    var m = 3+q((l+40)/44), d = l+28-31*q(m/4);
    return Date.UTC(y,m-1,d);
  }
  function localHolidayMessages(now, cfg) {
    var list = cfg.holiday_greetings;
    if (!Array.isArray(list)) { return []; } // old cached v2.2 snapshot
    var y = now.getFullYear(), month = now.getMonth()+1, day = now.getDate();
    var localDate = Date.UTC(y,month-1,day), week = new Date(localDate).getUTCDay();
    var fixed = pad(month)+"-"+pad(day), names = ["sun","mon","tue","wed","thu","fri","sat"];
    var out = [], easter = null;
    for (var i=0; i<list.length; i++) {
      var entry = list[i];
      if (!entry || typeof entry.date !== "string" || typeof entry.message !== "string" || !entry.message) { continue; }
      var rule=entry.date, match=rule===fixed, nth=/^(\d\d):(sun|mon|tue|wed|thu|fri|sat):([1-5])$/.exec(rule);
      var move=/^easter(?:([+-][0-9]{1,2}))?$/.exec(rule);
      if (nth) { match=Number(nth[1])===month && nth[2]===names[week] && Number(nth[3])===Math.floor((day-1)/7)+1; }
      if (move && Math.abs(Number(move[1]||0))<=60 && y>=1583) {
        if (easter===null) { easter=easterUTC(y); }
        match=localDate===easter+Number(move[1]||0)*86400000;
      }
      if (match && out.indexOf(entry.message)===-1) { out.push(entry.message); }
    }
    return out;
  }
  var lastGreeting = null, lastGreetingSun = false;
  function updateClock() {
    // The visible clock stays Tallinn time, while the dim schedule follows
    // the device's configured local time (including its local DST changes).
    var now = new Date(), d = tallinn(now.getTime()), h = d.getUTCHours(), cfg = config();
    var localHour = now.getHours();
    var start = cfg.night_start_hour, end = cfg.night_end_hour;
    var brightness = cfg.night_brightness_percent;
    if (!finite(start) || start < 0 || start > 23 || Math.floor(start) !== start) { start = defaults.night_start_hour; }
    if (!finite(end) || end < 0 || end > 23 || Math.floor(end) !== end) { end = defaults.night_end_hour; }
    if (!finite(brightness) || brightness < 5 || brightness > 100) { brightness = defaults.night_brightness_percent; }
    var night = start !== end && (start > end ? localHour >= start || localHour < end : localHour >= start && localHour < end);
    text(id("clock"), pad(h) + ":" + pad(d.getUTCMinutes()));
    text(id("date"), days[d.getUTCDay()] + ", " + d.getUTCDate() + " " + months[d.getUTCMonth()] + " " + d.getUTCFullYear());
    document.body.className = night ? "night" : "";
    if (document.documentElement) { document.documentElement.className = night ? "night" : ""; }
    var dashboard = id("dashboard"), opacity = night ? String(brightness/100) : "";
    if (dashboard.style && dashboard.style.opacity !== opacity) { dashboard.style.opacity = opacity; }
    text(id("mode"), night ? "Night mode · " + brightness + "%" : "Day mode");
    var morningStart = cfg.morning_start_hour, morningEnd = cfg.morning_end_hour;
    if (!finite(morningStart) || morningStart < 0 || morningStart > 23 || Math.floor(morningStart) !== morningStart) { morningStart = defaults.morning_start_hour; }
    if (!finite(morningEnd) || morningEnd < 0 || morningEnd > 23 || Math.floor(morningEnd) !== morningEnd) { morningEnd = defaults.morning_end_hour; }
    var morning = morningStart !== morningEnd && (morningStart > morningEnd ?
      localHour >= morningStart || localHour < morningEnd : localHour >= morningStart && localHour < morningEnd);
    var top = id("top"), greetingClass = morning ? "top greeting-active" : "top";
    var holidays = morning ? localHolidayMessages(now,cfg) : [];
    if (holidays.length) { greetingClass += " holiday-active"; }
    // Start with the first configured match at the start of the interval,
    // then alternate every 15 seconds so same-date holidays are never lost.
    var elapsed = (localHour*3600+now.getMinutes()*60+now.getSeconds()-morningStart*3600+86400)%86400;
    var message = !morning ? "" : holidays.length ? holidays[Math.floor(elapsed/15)%holidays.length] : "Good morning!";
    var showSun = morning && !holidays.length;
    var changed = top.className !== greetingClass || lastGreeting !== message || lastGreetingSun !== showSun;
    if (changed) {
      top.className = greetingClass;
      var greeting = id("greeting");
      text(greeting,holidays.length ? "" : message);
      if (holidays.length) { greeting.appendChild(el("span","holiday-message",message)); }
      if (showSun) {
        var sun = el("img","greeting-sun");
        sun.src = "sun.png"; sun.alt = ""; greeting.appendChild(sun);
      }
      lastGreeting = message; lastGreetingSun = showSun;
    }
    return changed;
  }
  function age(timestamp) {
    if (!finite(timestamp)) { return "unknown"; }
    var mins = Math.max(0, Math.floor((seconds() - timestamp) / 60));
    if (mins < 1) { return "just now"; }
    if (mins < 60) { return mins + "m ago"; }
    if (mins < 1440) { return Math.floor(mins / 60) + "h ago"; }
    return Math.floor(mins / 1440) + "d ago";
  }
  function stamp(timestamp) {
    if (!finite(timestamp)) { return "unknown"; }
    var d = tallinn(timestamp * 1000);
    return pad(d.getUTCDate()) + "." + pad(d.getUTCMonth() + 1) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
  }
  function stale(record, interval) {
    return !record || !!record.error || !finite(record.fetched_at) ||
      seconds() - record.fetched_at > interval * 120 + 60 || record.fetched_at > seconds() + 300;
  }
  function weatherName(code) {
    if (code === 0) { return "Clear"; }
    if (code === 1 || code === 2) { return "Partly cloudy"; }
    if (code === 3) { return "Overcast"; }
    if (code === 45 || code === 48) { return "Fog"; }
    if ([71,73,75,77,85,86].indexOf(code) !== -1) { return "Snow"; }
    if (finite(code) && code >= 95) { return "Thunderstorms"; }
    if ([51,53,55,56,57,61,63,65,66,67,80,81,82].indexOf(code) !== -1) { return "Rain"; }
    return "";
  }
  function degree(value) { return finite(value) ? Math.round(value) + "°" : "—"; }
  function renderWeather() {
    var r = snapshot && snapshot.weather, v = r && r.value;
    var status = id("weather-status");
    if (!v || !finite(v.temperature)) {
      text(id("temperature"), "—"); text(id("weather-detail"), "Weather unavailable");
      text(status, "No weather observation"); status.className = "status stale"; return;
    }
    var old = stale(r, config().weather_refresh_minutes) || !finite(v.observed_at) || seconds() - v.observed_at > 2700;
    text(id("temperature"), degree(v.temperature) + "C");
    text(id("weather-detail"), [weatherName(v.code), "Feels " + degree(v.feels), "Low " + degree(v.low), "High " + degree(v.high)].filter(function (x) { return !!x; }).join(" · "));
    text(status, (old ? "STALE · " : "") + "Observed " + stamp(v.observed_at));
    status.className = "status" + (old ? " stale" : "");
  }
  function formatPrice(n) {
    if (!finite(n)) { return "—"; }
    var s = n.toFixed(Math.abs(n) < 10 ? 4 : 2).split(".");
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return s.join(".");
  }
  // Rounded OUTWARD axis bounds; all candles retain their actual OHLC.
  // Flat series gets a nonzero plotting range, not invented observations.
  function axisBounds(low, high) {
    var span = high-low;
    if (span === 0) { span = Math.max(Math.abs(low)*.02, .000001); low -= span/2; high += span/2; }
    var step = Math.pow(10, Math.floor(Math.log(high-low)/Math.LN10));
    var lower = Math.floor(low/step)*step, upper = Math.ceil(high/step)*step;
    if (!finite(lower) || !finite(upper) || upper <= lower) { return [low,high]; }
    return [lower,upper];
  }
  function axisPrice(value) {
    var magnitude = Math.abs(value), divisor = magnitude >= 1e9 ? 1e9 : magnitude >= 1e6 ? 1e6 : magnitude >= 1e3 ? 1e3 : 1;
    var unit = divisor === 1e9 ? "B" : divisor === 1e6 ? "M" : divisor === 1e3 ? "k" : "";
    return String(Number((value/divisor).toPrecision(10)))+unit;
  }
  function axisDate(epoch) {
    var d = new Date(epoch*1000);
    return pad(d.getUTCDate())+"."+pad(d.getUTCMonth()+1);
  }
  function graph(node, bars) {
    var c = el("canvas"), ctx, valid = [], low = Infinity, high = -Infinity, i, b;
    if (!Array.isArray(bars) || !bars.length) {
      node.appendChild(el("span","chart-note stale","No OHLC")); return;
    }
    // Keep invalid provider sessions as blank spaces. Never synthesize colors,
    // prices or missing candle fields from the close-only legacy history.
    for (i = 0; i < bars.length; i++) {
      b = bars[i];
      if (Array.isArray(b) && b.length === 5 && finite(b[0]) && finite(b[1]) &&
          finite(b[2]) && finite(b[3]) && finite(b[4]) &&
          b[3] <= Math.min(b[1],b[4]) && b[2] >= Math.max(b[1],b[4])) {
        valid[i] = b; low = Math.min(low,b[3]); high = Math.max(high,b[2]);
      }
    }
    if (!finite(low) || !finite(high)) {
      node.appendChild(el("span","chart-note stale","No OHLC")); return;
    }
    var bounds = axisBounds(low,high);
    low = bounds[0]; high = bounds[1];
    c.width = 300; c.height = 60;
    try { ctx = c.getContext && c.getContext("2d"); } catch (e) {}
    if (!ctx) { node.appendChild(el("span","chart-note","Chart unavailable")); return; }
    var step = (c.width - 4) / bars.length, width = Math.max(2,Math.floor(step * 0.64));
    function slotX(index) { return 2 + step * (index + .5); }
    function y(n) { return high === low ? 30 : 12 + 36 * (high - n) / (high - low); }
    // A horizontal tick at each price label, on the same scale as the wicks.
    ctx.strokeStyle = "#39404a"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0,y(high)); ctx.lineTo(c.width,y(high));
    ctx.moveTo(0,y(low)); ctx.lineTo(c.width,y(low));
    // Endpoint date ticks use exactly the same x coordinate as the
    // provider slot, even when the first or last OHLC bar is missing.
    ctx.moveTo(slotX(0),y(low)+3); ctx.lineTo(slotX(0),c.height-1);
    if (bars.length > 1) {
      ctx.moveTo(slotX(bars.length-1),y(low)+3); ctx.lineTo(slotX(bars.length-1),c.height-1);
    }
    ctx.stroke();
    var gaps = 0;
    for (i = 0; i < bars.length; i++) {
      b = valid[i]; if (!b) { gaps++; continue; }
      var x = slotX(i), top = Math.min(y(b[1]),y(b[4])), bottom = Math.max(y(b[1]),y(b[4]));
      var color = b[4] > b[1] ? "#7ecba4" : b[4] < b[1] ? "#e78b91" : "#9aa6b6";
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x,y(b[2])); ctx.lineTo(x,y(b[3])); ctx.stroke();
      // A doji is rendered as a one-pixel horizontal mark, not a fabricated price range.
      ctx.fillRect(x-width/2,top,width,Math.max(1,bottom-top));
    }
    c.title = "Daily open/high/low/close, one month" + (gaps ? " · missing sessions: " + gaps : "");
    var frame = el("div","chart-frame"), plot = el("div","chart-plot"), scale = el("div","chart-scale");
    var ticks = el("div","chart-ticks"), upper=el("span","axis-high",axisPrice(high)), lower=el("span","axis-low",axisPrice(low));
    upper.title=String(high); lower.title=String(low);
    ticks.appendChild(upper); ticks.appendChild(lower); scale.appendChild(ticks);
    plot.appendChild(c);
    // Date endpoints identify the first/last provider slots, even when an
    // endpoint is missing OHLC. UTC calendar dates; evenly spaced sessions.
    var dates = el("div","chart-dates"), first=bars[0] && bars[0][0], last=bars[bars.length-1] && bars[bars.length-1][0];
    if (finite(first) && finite(last)) {
      dates.title="Provider session timestamps in UTC (DD.MM); equal spacing by session";
      if (first === last) { dates.appendChild(el("span","axis-single",axisDate(first))); }
      else {
        var firstLabel=el("span","axis-first",axisDate(first)), lastLabel=el("span","axis-last",axisDate(last));
        firstLabel.axisFraction=slotX(0)/c.width;
        lastLabel.axisFraction=slotX(bars.length-1)/c.width;
        dates.appendChild(firstLabel); dates.appendChild(lastLabel);
      }
      plot.appendChild(dates);
    }
    if (gaps) {
      var gapNote=el("div","axis-gap stale",gaps+" gap"+(gaps===1?"":"s"));
      gapNote.title="OHLC gaps: "+gaps; scale.appendChild(gapNote);
    }
    frame.appendChild(plot); frame.appendChild(scale); node.appendChild(frame);
  }
  function renderMarkets() {
    var node = id("market-list"), markets = snapshot && snapshot.markets || {}, cfg = config();
    clear(node);
    if (!cfg.watchlist.length) { node.appendChild(el("p","muted","No symbols selected")); }
    for (var i = 0; i < cfg.watchlist.length; i++) {
      var symbol = cfg.watchlist[i], r = markets[symbol], v = r && r.value;
      var row = el("div","market-row"), label = el("div","stock-symbol",names[symbol] || symbol);
      var chart = el("div","chart"), price = el("div","price","—"), delta = el("div","change","—");
      var old = stale(r, cfg.market_refresh_minutes);
      if (!v || v.provider_symbol !== symbol || !finite(v.price)) {
        label.appendChild(el("small","stale","Unavailable"));
      } else {
        var oldQuote = !finite(v.observed_at) || seconds() - v.observed_at > 36 * 3600;
        // Hide the entire old-quote timestamp annotation. Fetch failures
        // remain explicitly stale; a recent observation retains its timestamp.
        if (old) { label.appendChild(el("small","stale",oldQuote ? "STALE" : "STALE · "+stamp(v.observed_at))); }
        else if (!oldQuote) { label.appendChild(el("small","",stamp(v.observed_at))); }
        text(price, formatPrice(v.price));
        if (v.currency && v.currency !== "USD") { price.appendChild(el("div","status",v.currency)); }
        if (finite(v.change)) {
          text(delta, (v.change > 0 ? "+" : "") + v.change.toFixed(2) + "%");
          delta.className = "change" + (v.change > 0 ? " up" : v.change < 0 ? " down" : "");
        }
        graph(chart, v.candles);
      }
      row.appendChild(label); row.appendChild(chart); row.appendChild(price); row.appendChild(delta); node.appendChild(row);
    }
  }
  function cleanTitle(s) { return String(s).toLowerCase().replace(/[^a-z0-9\u00c0-\u024f ]+/g," ").replace(/\s+/g," ").replace(/^\s+|\s+$/g,""); }
  function sameTitle(a, b) {
    if (a === b) { return true; }
    var aw = a.split(" "), bw = b.split(" "), common = 0, seen = {};
    for (var i = 0; i < bw.length; i++) { seen["_" + bw[i]] = true; }
    for (var j = 0; j < aw.length; j++) {
      if (seen["_" + aw[j]]) { common++; delete seen["_" + aw[j]]; }
    }
    return aw.length > 4 && bw.length > 4 && common / Math.max(aw.length,bw.length) >= 0.78;
  }
  var categories = ["general","geopolitics","business","technology","science","health","entertainment","sports"];
  var topicFeeds = ["business","technology","science","health","entertainment","sports"];
  var geoFeeds = ["World","Baltic","Nordic"];
  var feedNames = ["Top","World","Baltic","Nordic"].concat(topicFeeds);
  var patterns = {
    entertainment: /\b(celebrity|celebrities|actor|actress|movie|film festival|box office|grammy|oscars|pop star|music album|reality show)\b/i,
    sports: /\b(football|soccer|basketball|tennis|cricket|hockey|olympics|nfl|nba|premier league|champions league|formula 1)\b/i,
    geopolitics: /\b(nato|ukraine|russia|military|ceasefire|sanctions|geopolitic\w*|missile|airspace|diplomat\w*|defence|defense|invasion|armed conflict|war|troops)\b/i,
    technology: /\b(software|semiconductor|artificial intelligence|cybersecurity|smartphone|chipmaker)\b/i,
    science: /\b(telescope|astronom\w*|physics|scientists|space mission)\b/i,
    health: /\b(vaccine|pandemic|hospital|disease|public health)\b/i,
    business: /\b(stock market|earnings|inflation|interest rates|merger|acquisition)\b/i
  };
  function mixSettings() {
    var mix = config().news_mix, total = 0, i, n;
    if (mix) {
      for (i = 0; i < categories.length; i++) {
        n = mix[categories[i]];
        if (!finite(n) || Math.floor(n) !== n || n < 0 || n > 100) { return null; }
        total += n;
      }
      return total === 100 ? mix : null;
    }
    // Compatibility ONLY for a cached v1 snapshot, before a successful v2 refresh.
    if (snapshot) { return {general:43,geopolitics:57,business:0,technology:0,science:0,health:0,entertainment:0,sports:0}; }
    return null;
  }
  function selectNews(feeds) {
    var mix = mixSettings(); if (!mix) { return []; }
    var prepared = {}, pools = {}, used = {}, quotas = {}, seen = [], selected = [], i, j, k;
    function recent(item) {
      return item && typeof item.title === "string" && finite(item.published_at) &&
        seconds() - item.published_at >= 0 && seconds() - item.published_at < 86400 &&
        /^https?:\/\//i.test(item.url);
    }
    for (i = 0; i < feedNames.length; i++) {
      var f = feedNames[i], record = feeds[f], list = record && Array.isArray(record.value) ? record.value : [];
      prepared[f] = [];
      for (j = 0; j < list.length; j++) {
        if (recent(list[j])) { prepared[f].push({item:list[j], key:cleanTitle(list[j].title), feed:f, record:record}); }
      }
    }
    function matches(key, sources) {
      for (var a = 0; a < sources.length; a++) {
        var entries = prepared[sources[a]];
        for (var b = 0; b < entries.length; b++) { if (sameTitle(key,entries[b].key)) { return true; } }
      }
      return false;
    }
    function classify(entry) {
      // Dedicated section membership wins; exact/fuzzy overlap and keywords
      // classify mixed feeds. Priority is fixed to resolve multi-topic articles.
      var priority = ["entertainment","sports","technology","science","health","business"];
      for (var a = 0; a < priority.length; a++) {
        if (entry.feed === priority[a] || matches(entry.key,[priority[a]])) { return priority[a]; }
      }
      for (var b = 0; b < priority.length; b++) {
        if (patterns[priority[b]].test(entry.item.title)) { return priority[b]; }
      }
      if (geoFeeds.indexOf(entry.feed) !== -1 || patterns.geopolitics.test(entry.item.title) || matches(entry.key,geoFeeds)) { return "geopolitics"; }
      return "general";
    }
    for (i = 0; i < feedNames.length; i++) {
      var entries = prepared[feedNames[i]];
      for (j = 0; j < entries.length; j++) { entries[j].category = classify(entries[j]); }
    }
    // Assemble ranked candidates, preserving the regional preference World,
    // Baltic, Nordic, World, then mixed Top when it supplies more geo stories.
    function pool(category) {
      var order = category === "geopolitics" ? ["World","Baltic","Nordic","World","Top"] :
        category === "general" ? ["Top"] : [category,"Top","World","Baltic","Nordic"];
      var indices = {}, out = [], progressed = true;
      while (progressed) {
        progressed = false;
        for (var a = 0; a < order.length; a++) {
          var f = order[a], entries = prepared[f], ix = indices[f] || 0;
          while (ix < entries.length) {
            var e = entries[ix++]; indices[f] = ix;
            if (e.category === category) { out.push(e); progressed = true; break; }
          }
        }
      }
      return out;
    }
    var slots = 7, remainder = [], assigned = 0;
    for (i = 0; i < categories.length; i++) {
      var cat = categories[i], exact = slots * mix[cat] / 100;
      quotas[cat] = Math.floor(exact); assigned += quotas[cat];
      remainder.push({category:cat, remainder:exact-quotas[cat], index:i});
      pools[cat] = mix[cat] > 0 ? pool(cat) : []; used[cat] = 0;
    }
    remainder.sort(function(a,b){return b.remainder-a.remainder || a.index-b.index;});
    for (i = 0; assigned < slots; i++) {
      if (mix[remainder[i].category] > 0) { quotas[remainder[i].category]++; assigned++; }
    }
    function take(cat) {
      while (pools[cat].length) {
        var e = pools[cat].shift(), duplicate = false;
        for (var a = 0; a < seen.length; a++) { if (sameTitle(e.key,seen[a])) { duplicate = true; break; } }
        if (duplicate) { continue; }
        seen.push(e.key); selected.push(e); used[cat]++; return true;
      }
      return false;
    }
    // Round-robin the allocated categories, then redistribute scarce slots
    // using largest weighted deficit, but ONLY among positive-weight pools.
    var progress = true;
    while (progress && selected.length < slots) {
      progress = false;
      for (i = 0; i < categories.length; i++) {
        k = categories[i];
        if (used[k] < quotas[k] && take(k)) { progress = true; }
      }
    }
    while (selected.length < slots) {
      var ranked = categories.filter(function(cat){return mix[cat] > 0 && pools[cat].length;});
      ranked.sort(function(a,b){
        return ((selected.length+1)*mix[b]/100-used[b])-((selected.length+1)*mix[a]/100-used[a]) ||
          categories.indexOf(a)-categories.indexOf(b);
      });
      if (!ranked.length) { break; }
      for (i = 0; i < ranked.length; i++) { if (take(ranked[i])) { break; } }
      if (i === ranked.length) { break; }
    }
    return selected;
  }
  function viewport() {
    var doc = document.documentElement || {};
    var w = typeof window !== "undefined" ? window.innerWidth : 0;
    var h = typeof window !== "undefined" ? window.innerHeight : 0;
    return [w || doc.clientWidth || 1920,h || doc.clientHeight || 900];
  }
  // Fit the longest unbroken holiday word using the actual rendered width.
  // Reset on every density/viewport change; never resize the ordinary sun.
  function fitHoliday() {
    var message = id("greeting").firstChild;
    if (!message || message.className !== "holiday-message") { return; }
    var size = 100;
    message.style.fontSize = "";
    message.style.wordWrap = "normal";
    message.style.overflowWrap = "normal";
    while (message.clientWidth && message.scrollWidth > message.clientWidth && size > 65) {
      size -= 5;
      message.style.fontSize = size + "%";
    }
    // Exceptional custom single words can be much longer than the built-in
    // greetings. Prefer a visible wrap over microscopic text or clipping.
    if (message.clientWidth && message.scrollWidth > message.clientWidth) {
      message.style.wordWrap = "break-word";
      message.style.overflowWrap = "break-word";
    }
  }
  // The rare high-precision tick may be wider than its narrow axis.
  // Measure the real label at each layout tier; shrink only axis text.
  function fitAxes() {
    var root = id("market-list");
    if (!root.getElementsByTagName) { return; }
    function fitLabel(label, available) {
      var size=100;
      label.style.fontSize="";
      while (available && label.offsetWidth>available && size>60) {
        size-=5; label.style.fontSize=size+"%";
      }
      if (available && label.offsetWidth>available) {
        label.style.fontSize=Math.max(1,Math.floor(size*available/label.offsetWidth))+"%";
      }
    }
    // V2.3.1 had a 25%-wide chart cell with 7px right padding (3px
    // in micro) and a full-width canvas. Reserve that exact same plot
    // width, independent of the extra separate price-axis column.
    var divs=root.getElementsByTagName("div"), i, label;
    var padRight=id("dashboard").className==="micro" ? 3 : 7;
    for (i=0; i<divs.length; i++) {
      if (divs[i].className!=="chart-plot") { continue; }
      var row=divs[i].parentNode.parentNode.parentNode;
      if (row && row.className==="market-row" && row.clientWidth) {
        divs[i].style.width=Math.max(1,row.clientWidth*.25-padRight)+"px";
      }
    }
    var spans = root.getElementsByTagName("span");
    for (i=0; i<spans.length; i++) {
      label=spans[i];
      if (label.className==="axis-high" || label.className==="axis-low") {
        fitLabel(label,label.parentNode.clientWidth);
      }
    }
    for (i=0; i<divs.length; i++) {
      var strip=divs[i];
      if (strip.className==="axis-gap stale") {
        fitLabel(strip,strip.parentNode.firstChild.clientWidth); continue;
      }
      if (strip.className!=="chart-dates" || !strip.clientWidth) { continue; }
      var labels=strip.getElementsByTagName("span");
      if (labels.length!==2) { continue; }
      var available=strip.clientWidth, a=labels[0], b=labels[1], half=Math.floor((available-4)/2);
      if (half<1) { continue; }
      fitLabel(a,half); fitLabel(b,half);
      // Center on the actual tick when room allows. Clamp at plot edges
      // and reserve four pixels between endpoint labels.
      var aw=a.offsetWidth,bw=b.offsetWidth;
      var ax=Math.max(0,Math.min(available-aw-bw-4,a.axisFraction*available-aw/2));
      var bx=Math.max(ax+aw+4,Math.min(available-bw,b.axisFraction*available-bw/2));
      a.style.left=Math.round(ax)+"px";
      b.style.left=Math.round(bx)+"px"; b.style.right="auto";
    }
  }
  function fits() {
    var root = id("dashboard"), size = viewport();
    if (!root.getBoundingClientRect) { return true; }
    var bounds = root.getBoundingClientRect();
    // Rect is independent of scroll position; include everything, not just news.
    var height = finite(bounds.height) ? bounds.height : bounds.bottom - bounds.top;
    return height <= size[1] - 2 && (!root.scrollWidth || root.scrollWidth <= size[0] + 1);
  }
  function density() {
    var size = viewport();
    return size[0] >= 1500 && size[1] >= 790 ? 0 : size[0] >= 1100 && size[1] >= 620 ? 1 :
      size[0] >= 800 && size[1] >= 460 ? 2 : 3;
  }
  var tiers = ["","compact","dense","micro"], pages = [], pageIndex = 0, feedStatus = "";
  function drawPage(entries) {
    var node = id("news-list"); clear(node);
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i], item = entry.item, row = el("div","headline" + (entries.length === 1 ? " full" : ""));
      var link = el("a","",entry.fragment !== undefined ? entry.fragment : item.title);
      if (entry.fragment !== undefined) { link.title = item.title; }
      link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer";
      row.appendChild(link);
      var old = stale(entry.record,config().news_refresh_minutes);
      row.appendChild(el("div","headline-meta" + (old ? " stale" : ""),
        (old ? "STALE FEED · " : "") + item.source + " · " + age(item.published_at) + " · " + entry.feed + (entry.part ? " · Part " + entry.part : "")));
      node.appendChild(row);
    }
  }
  function showPage() {
    if (!pages.length) { return; }
    if (pageIndex >= pages.length) { pageIndex = 0; }
    drawPage(pages[pageIndex]);
    text(id("news-status"), (pages.length > 1 ? "News " + (pageIndex+1) + "/" + pages.length + " · " : "") + feedStatus);
  }
  function renderNews() {
    var node = id("news-list"), feeds = snapshot && snapshot.news || {}, items = selectNews(feeds), unavailable = 0, i;
    for (i = 0; i < feedNames.length; i++) {
      if (stale(feeds[feedNames[i]],config().news_refresh_minutes)) { unavailable++; }
    }
    feedStatus = unavailable ? unavailable + "/" + feedNames.length + " feeds stale or unavailable" : "Google News · past 24h";
    id("news-status").className = "small-note" + (unavailable ? " stale" : "");
    // Reserve space for the longest page counter while measuring.
    text(id("news-status"),"News 999/999 · " + feedStatus);
    clear(node);
    var tier = density(), root = id("dashboard");
    root.className = tiers[tier]; fitHoliday(); fitAxes();
    while (!fits() && tier < tiers.length-1) { root.className = tiers[++tier]; fitHoliday(); fitAxes(); }
    pages = [];
    if (!items.length) {
      pageIndex = 0;
      node.appendChild(el("p","muted",!mixSettings() && snapshot ? "News mix invalid or unavailable" : "No recent headlines available"));
      text(id("news-status"),feedStatus); return;
    }
    // Measure the actual rendered whole dashboard. Keep every selected title.
    // If a single long title is too tall, paginate the original text itself,
    // preferring word boundaries; the link retains the complete original title.
    // If even the market-only layout cannot fit, scrolling is the last resort.
    var page = [], baselineFits = fits();
    function fragment(entry, value, part) {
      return {item:entry.item, key:entry.key, feed:entry.feed, record:entry.record,
        category:entry.category, fragment:value, part:part};
    }
    for (i = 0; i < items.length; i++) {
      var trial = page.concat([items[i]]);
      drawPage(trial);
      if (fits()) { page = trial; continue; }
      if (page.length) { pages.push(page); page = []; }
      drawPage([items[i]]);
      if (fits() || !baselineFits) { page = [items[i]]; continue; }
      var remaining = items[i].item.title, part = 0;
      while (remaining.length) {
        var lo = 1, hi = remaining.length, best = 0;
        while (lo <= hi) {
          var mid = Math.floor((lo + hi)/2);
          drawPage([fragment(items[i],remaining.slice(0,mid),"999/999")]);
          if (fits()) { best = mid; lo = mid+1; } else { hi = mid-1; }
        }
        if (!best) { pages.push([fragment(items[i],remaining,String(++part))]); break; }
        if (best < remaining.length) {
          var boundary = remaining.lastIndexOf(" ",best);
          if (boundary > best/2) { best = boundary+1; }
        }
        pages.push([fragment(items[i],remaining.slice(0,best),String(++part))]);
        remaining = remaining.slice(best);
      }
    }
    if (page.length) { pages.push(page); }
    showPage();
  }
  function rotateNews() {
    if (pages.length > 1) { pageIndex = (pageIndex+1) % pages.length; showPage(); }
  }
  function render() {
    updateClock(); renderWeather(); renderMarkets();
    var s = snapshot, node = id("connection"), old = !s || transportError || !finite(s.generated_at) ||
      seconds() - s.generated_at > Math.min(config().market_refresh_minutes,config().weather_refresh_minutes,config().news_refresh_minutes) * 120 + 60;
    text(node, !s ? "Data snapshot unavailable" : (transportError ? "Connection failed · retained snapshot · " : old ? "STALE SNAPSHOT · " : "Snapshot published ") + age(s.generated_at));
    node.className = old ? "stale" : "";
    renderNews();
  }
  function poll() {
    if (loading) { return; }
    loading = true;
    var xhr = new XMLHttpRequest(), completed = false;
    var timer = setTimeout(function () { try { xhr.abort(); } catch (e) {} finish(false); }, 15000);
    function finish(ok) {
      if (completed) { return; }
      completed = true; loading = false; clearTimeout(timer); transportError = !ok; render();
    }
    try {
      xhr.open("GET","data.json?t=" + new Date().getTime(),true);
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) { return; }
        try {
          if (xhr.status < 200 || xhr.status >= 300) { finish(false); return; }
          var s = JSON.parse(xhr.responseText);
          if (s.schema !== 1 || !s.config || !s.markets || !s.news || !s.weather ||
              !Array.isArray(s.config.watchlist)) { finish(false); return; }
          snapshot = s; finish(true);
        } catch (e) { finish(false); }
      };
      xhr.send(null);
    } catch (e) { finish(false); }
  }
  render(); poll();
  // Header width can change at the greeting boundaries. Re-measure and
  // repack news immediately instead of waiting for the next data poll.
  setInterval(function () { if (updateClock()) { renderNews(); } }, 1000);
  setInterval(poll, 30000); setInterval(rotateNews,15000);
  if (typeof window !== "undefined") {
    if (window.addEventListener) { window.addEventListener("resize",render,false); window.addEventListener("load",render,false); }
    else if (window.attachEvent) { window.attachEvent("onresize",render); window.attachEvent("onload",render); }
    // A self-hosted font can load after the first measure on newer browsers.
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) { document.fonts.ready.then(render); }
  }
}());
