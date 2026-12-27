/* Optional offline test using an already-installed Node.js, not a runtime dependency. */
var fs = require("fs"), vm = require("vm"), assert = require("assert"), path = require("path");
var root = path.join(__dirname, "..", "public");
var seed = JSON.parse(fs.readFileSync(path.join(root, "data.json"), "utf8"));
var script = fs.readFileSync(path.join(root, "app.js"), "utf8");
var clock = Date.UTC(2026,11,27,12,0), payload = seed, failing = false, intervals = [];
function Node(tag) { this.tag = tag; this.children = []; this.className = ""; this._text = ""; }
Object.defineProperty(Node.prototype, "firstChild", {get:function(){return this.children[0];}});
Object.defineProperty(Node.prototype, "textContent", {get:function(){return this._text + this.children.map(function(c){return c.textContent;}).join("");},set:function(v){this._text=String(v);this.children=[];}});
Node.prototype.appendChild=function(node){this.children.push(node);};
Node.prototype.removeChild=function(node){this.children.splice(this.children.indexOf(node),1);};
Node.prototype.getContext=function(){return {beginPath:function(){},moveTo:function(){},lineTo:function(){},stroke:function(){}};};
var nodes={}, doc={body:new Node("body"),getElementById:function(id){return nodes[id]||(nodes[id]=new Node("div"));},createElement:function(tag){return new Node(tag);}};
function FakeDate(ms){return typeof ms==="undefined"?new Date(clock):new Date(ms);}
FakeDate.UTC=Date.UTC;
function XHR(){this.readyState=0;this.status=0;}
XHR.prototype.open=function(){};
XHR.prototype.send=function(){this.readyState=4;this.status=failing?0:200;this.responseText=JSON.stringify(payload);this.onreadystatechange();};
XHR.prototype.abort=function(){};
var context={document:doc,Date:FakeDate,XMLHttpRequest:XHR,setInterval:function(fn,ms){intervals.push([fn,ms]);},setTimeout:function(){return 1;},clearTimeout:function(){}};
vm.runInNewContext(script,context);
var tick=intervals.filter(function(x){return x[1]===1000;})[0][0];
var poll=intervals.filter(function(x){return x[1]===30000;})[0][0];
assert.strictEqual(nodes.clock.textContent,"14:00");
assert.strictEqual(nodes.temperature.textContent,"—");
assert.strictEqual((nodes["market-list"].textContent.match(/Unavailable/g)||[]).length,8);
var t=clock/1000-30;
function rec(value,error){return {value:value,fetched_at:t,attempted_at:t,error:error||null};}
payload=JSON.parse(JSON.stringify(seed)); payload.generated_at=t;
payload.weather=rec({temperature:-2,feels:-4,low:-6,high:1,code:71,observed_at:t});
payload.config.watchlist.forEach(function(s,i){payload.markets[s]=rec({price:100,change:1,history:[90,100],currency:"USD",observed_at:t},i===0?"offline":null);});
var stories=["Testing headline about mountains","Fixture: ocean currents studied","Mock news about satellites","Fictional test about computers","Example headline for city parks","Synthetic headline about rail trains","Placeholder test about history"];
["Top","World","Baltic","Nordic"].forEach(function(k,i){payload.news[k]=rec(stories.slice(i*2,i*2+2).map(function(s){return {title:s,source:"TEST FIXTURE",url:"https://example.invalid/story",published_at:t};}));});
poll();
assert.strictEqual(nodes.temperature.textContent,"-2°C");
assert.ok(nodes["market-list"].textContent.indexOf("STALE")>=0);
assert.strictEqual(nodes["news-list"].children.length,7);
assert.strictEqual(nodes["market-list"].children.length,8);
payload.config.watchlist.forEach(function(s){payload.markets[s].error="fixture offline";});
payload.weather.error="fixture offline";
["Top","World","Baltic","Nordic"].forEach(function(k){payload.news[k].error="fixture offline";});
poll();
assert.strictEqual((nodes["market-list"].textContent.match(/STALE/g)||[]).length,8);
assert.ok(nodes["weather-status"].textContent.indexOf("STALE")>=0);
assert.strictEqual((nodes["news-list"].textContent.match(/STALE FEED/g)||[]).length,7);
clock=Date.UTC(2026,11,27,21,0);tick();assert.strictEqual(nodes.clock.textContent,"23:00");assert.strictEqual(doc.body.className,"night");
clock=Date.UTC(2026,2,29,0,59);tick();assert.strictEqual(nodes.clock.textContent,"02:59");
clock=Date.UTC(2026,2,29,1,0);tick();assert.strictEqual(nodes.clock.textContent,"04:00");
clock=Date.UTC(2026,9,25,0,59);tick();assert.strictEqual(nodes.clock.textContent,"03:59");
clock=Date.UTC(2026,9,25,1,0);tick();assert.strictEqual(nodes.clock.textContent,"03:00");
clock=Date.UTC(2026,11,27,12,1);failing=true;poll();
assert.ok(nodes.connection.textContent.indexOf("Connection failed")>=0);
assert.strictEqual(nodes.temperature.textContent,"-2°C");
clock=Date.UTC(2026,11,28,12,1);poll();
assert.ok(nodes["news-list"].textContent.indexOf("No recent headlines")>=0);
assert.ok(nodes["weather-status"].textContent.indexOf("STALE")>=0);
console.log("PASS: ES5 dashboard logic, empty data, mocked observations, stale status, news expiry, night mode, DST transitions, connection loss");
