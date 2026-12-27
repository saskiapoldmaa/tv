/* ES5 only. No framework, WebSocket, fetch(), external scripts or browser API keys. */
(function () {
  "use strict";
  var snapshot = null, transportError = false, loading = false;
  var defaults = {watchlist: ["^GSPC", "NVDA", "ANT", "AAPL", "MSFT", "INTC", "BTC-USD", "EURUSD=X"],
    market_refresh_minutes: 15, weather_refresh_minutes: 15, news_refresh_minutes: 15,
    night_start_hour: 22, night_end_hour: 7};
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
  function updateClock() {
    var d = tallinn(new Date().getTime()), h = d.getUTCHours(), cfg = config();
    var start = cfg.night_start_hour, end = cfg.night_end_hour;
    var night = start !== end && (start > end ? h >= start || h < end : h >= start && h < end);
    text(id("clock"), pad(h) + ":" + pad(d.getUTCMinutes()));
    text(id("date"), days[d.getUTCDay()] + ", " + d.getUTCDate() + " " + months[d.getUTCMonth()] + " " + d.getUTCFullYear());
    document.body.className = night ? "night" : "";
    text(id("mode"), night ? "Night mode" : "Day mode");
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
  function graph(node, values, color) {
    if (!values || values.length < 2) { return; }
    var c = el("canvas"), ctx;
    c.width = 120; c.height = 36;
    try { ctx = c.getContext && c.getContext("2d"); } catch (e) { return; }
    if (!ctx) { return; }
    var low = Math.min.apply(null, values), high = Math.max.apply(null, values);
    if (!finite(low) || !finite(high)) { return; }
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.beginPath();
    for (var i = 0; i < values.length; i++) {
      if (!finite(values[i])) { return; }
      var x = 2 + 116 * i / (values.length - 1);
      var y = high === low ? 18 : 32 - 28 * (values[i] - low) / (high - low);
      if (i === 0) { ctx.moveTo(x,y); } else { ctx.lineTo(x,y); }
    }
    ctx.stroke(); node.appendChild(c);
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
      if (!v || !finite(v.price)) {
        label.appendChild(el("small","stale","Unavailable"));
      } else {
        var oldQuote = !finite(v.observed_at) || seconds() - v.observed_at > 36 * 3600;
        label.appendChild(el("small", old || oldQuote ? "stale" : "",
          (old ? "STALE · " : oldQuote ? "Old quote · " : "") + stamp(v.observed_at)));
        text(price, formatPrice(v.price));
        if (v.currency) { price.appendChild(el("div","status",v.currency)); }
        if (finite(v.change)) {
          text(delta, (v.change > 0 ? "+" : "") + v.change.toFixed(2) + "%");
          delta.className = "change" + (v.change > 0 ? " up" : v.change < 0 ? " down" : "");
        }
        graph(chart, v.history, v.change > 0 ? "#7ecba4" : v.change < 0 ? "#e78b91" : "#8794a4");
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
  function selectNews(feeds) {
    var categories = ["Top","World","Baltic","Nordic"];
    var order = ["Top","World","Baltic","Nordic","Top","World","Top"];
    var cursors = {}, selected = [], seen = [], i;
    for (i = 0; i < categories.length; i++) { cursors[categories[i]] = 0; }
    function take(category) {
      var record = feeds[category], items = record && record.value || [];
      while (cursors[category] < items.length) {
        var item = items[cursors[category]++], key = cleanTitle(item.title), duplicate = false;
        if (!key || !finite(item.published_at) || seconds() - item.published_at < 0 || seconds() - item.published_at >= 86400 ||
            !/^https?:\/\//i.test(item.url)) { continue; }
        for (var n = 0; n < seen.length; n++) { if (sameTitle(key,seen[n])) { duplicate = true; break; } }
        if (duplicate) { continue; }
        seen.push(key); selected.push({item:item, category:category, record:record}); return true;
      }
      return false;
    }
    for (i = 0; i < order.length; i++) { take(order[i]); }
    while (selected.length < order.length) {
      var found = false;
      for (i = 0; i < categories.length; i++) { if (take(categories[i])) { found = true; break; } }
      if (!found) { break; }
    }
    return selected;
  }
  function renderNews() {
    var node = id("news-list"), feeds = snapshot && snapshot.news || {};
    var items = selectNews(feeds), categories = ["Top","World","Baltic","Nordic"], unavailable = 0, i;
    clear(node);
    for (i = 0; i < categories.length; i++) {
      if (stale(feeds[categories[i]], config().news_refresh_minutes)) { unavailable++; }
    }
    if (!items.length) { node.appendChild(el("p","muted",unavailable ? "No recent headlines available" : "No headlines in the past 24 hours")); }
    for (i = 0; i < items.length; i++) {
      var entry = items[i], item = entry.item, row = el("div","headline");
      var link = el("a","",item.title);
      link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer";
      row.appendChild(link);
      var old = stale(entry.record, config().news_refresh_minutes);
      row.appendChild(el("div","headline-meta" + (old ? " stale" : ""),
        (old ? "STALE FEED · " : "") + item.source + " · " + age(item.published_at) + " · " + entry.category));
      node.appendChild(row);
    }
    text(id("news-status"), unavailable ? unavailable + "/4 feeds stale or unavailable" : "Google News · top and regional feeds");
    id("news-status").className = "small-note" + (unavailable ? " stale" : "");
  }
  function render() {
    updateClock(); renderWeather(); renderMarkets(); renderNews();
    var s = snapshot, node = id("connection"), old = !s || transportError || !finite(s.generated_at) ||
      seconds() - s.generated_at > Math.min(config().market_refresh_minutes,config().weather_refresh_minutes,config().news_refresh_minutes) * 120 + 60;
    text(node, !s ? "Data snapshot unavailable" : (transportError ? "Connection failed · retained snapshot · " : old ? "STALE SNAPSHOT · " : "Snapshot published ") + age(s.generated_at));
    node.className = old ? "stale" : "";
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
  render(); poll(); setInterval(updateClock, 1000); setInterval(poll, 30000);
}());
