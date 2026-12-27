/* Offline ES5 DOM/canvas simulation. Geometry is a mock, not Chrome. */
var fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
var root=path.join(__dirname,"..","public"),seed=JSON.parse(fs.readFileSync(path.join(root,"data.json"),"utf8")),script=fs.readFileSync(path.join(root,"app.js"),"utf8");
var clock=Date.UTC(2026,11,27,12),t=clock/1000-30,payload=seed,failing=false,intervals=[],nodes={},draws=[],sizes=[1920,900],geometry=false,localOffsetMinutes=120;
function Node(tag){this.tag=tag;this.children=[];this.className="";this._text="";this.style={};}
Object.defineProperty(Node.prototype,"firstChild",{get:function(){return this.children[0];}});
Object.defineProperty(Node.prototype,"textContent",{get:function(){return this._text+this.children.map(function(c){return c.textContent;}).join("");},set:function(v){this._text=String(v);this.children=[];}});
Node.prototype.appendChild=function(n){this.children.push(n);};
Node.prototype.removeChild=function(n){this.children.splice(this.children.indexOf(n),1);};
Node.prototype.getContext=function(){return {beginPath:function(){},moveTo:function(){},lineTo:function(){},stroke:function(){},fillRect:function(x,y,w,h){draws.push([x,y,w,h,this.fillStyle]);}};};
var doc={body:new Node("body"),documentElement:new Node("html"),getElementById:function(id){return nodes[id]||(nodes[id]=new Node("div"));},createElement:function(tag){return new Node(tag);}};
var win={innerWidth:1920,innerHeight:900,addEventListener:function(){}};
doc.getElementById("dashboard").getBoundingClientRect=function(){
  if(!geometry)return {top:0,bottom:500,height:500};
  // Approximate deliberately constrained whole-page geometry; verifies
  // pagination control flow, not the CSS engine's actual pixel measurements.
  var tier=["","compact","dense","micro"].indexOf(nodes.dashboard.className),rowH=[51,39,31,24][tier],base=[190,140,105,80][tier];
  if (nodes.greeting && nodes.greeting.textContent) { base += [12,10,8,6][tier]; } // mock extra header wrap
  var rows=(nodes["market-list"]||{children:[]}).children.length,news=(nodes["news-list"]||{children:[]}).children,nh=0;
  var cols=(tier===3||news.length===1)?1:2,chars=Math.max(12,Math.floor((sizes[0]*.51/cols-20)/[10,9,8,7][tier]));
  for(var i=0;i<news.length;i+=cols){
    var h=0;for(var j=i;j<Math.min(i+cols,news.length);j++){h=Math.max(h,Math.ceil(news[j].textContent.length/chars)*[24,21,18,16][tier]+16);}nh+=h;
  }
  return {top:0,bottom:base+Math.max(rows*rowH,nh),height:base+Math.max(rows*rowH,nh)};
};
function FakeDate(ms){
  var d=new Date(typeof ms==="undefined"?clock:ms);
  d.getHours=function(){return new Date(d.getTime()+localOffsetMinutes*60000).getUTCHours();};
  return d;
}FakeDate.UTC=Date.UTC;
function XHR(){}XHR.prototype.open=function(){};XHR.prototype.send=function(){this.readyState=4;this.status=failing?0:200;this.responseText=JSON.stringify(payload);this.onreadystatechange();};XHR.prototype.abort=function(){};
vm.runInNewContext(script,{document:doc,window:win,Date:FakeDate,XMLHttpRequest:XHR,setInterval:function(fn,ms){intervals.push([fn,ms]);},setTimeout:function(){return 1;},clearTimeout:function(){}});
function timer(ms){return intervals.filter(function(x){return x[1]===ms;})[0][0];}
var tick=timer(1000),poll=timer(30000),rotate=timer(15000);
function clone(v){return JSON.parse(JSON.stringify(v));}
function rec(value,error){return {value:value,fetched_at:t,attempted_at:t,error:error||null};}
function stories(a){return a.map(function(title){return {title:title,source:"Fixture",url:"https://example.invalid/"+encodeURIComponent(title),published_at:t};});}
function setMix(a){Object.keys(payload.config.news_mix).forEach(function(k){payload.config.news_mix[k]=a[k]||0;});}
function links(){return nodes["news-list"].children.filter(function(n){return n.className.indexOf("headline")===0;}).map(function(n){return n.children[0];});}
function allPages(){
  var result=[],n=Number((nodes["news-status"].textContent.match(/News \d+\/(\d+)/)||[])[1]||1);
  for(var i=0;i<n;i++){assert.ok(nodes.dashboard.getBoundingClientRect().height<=sizes[1]-2,"mock viewport overflow");result=result.concat(links());rotate();}
  return result;
}
assert.strictEqual(nodes.clock.textContent,"14:00");
assert.strictEqual(nodes.temperature.textContent,"—");
assert.strictEqual((nodes["market-list"].textContent.match(/Unavailable/g)||[]).length,8);
payload=clone(seed);payload.generated_at=t;
payload.weather=rec({temperature:-2,feels:-4,low:-6,high:1,code:71,observed_at:t});
payload.config.watchlist.forEach(function(s,i){payload.markets[s]=rec({provider_symbol:s,price:100,change:1,history:[90,100],candles:[[t-86400,90,105,85,100],[t,101,110,95,98]],currency:"USD",observed_at:t},i===0?"offline":null);});
payload.markets.ANT.value.candles=[[t-86400,90,105,85,100],[t,null,null,null,null]];
delete payload.markets.INTC.value.candles; // legacy close-only history must NOT draw candles
payload.news.Top=rec(stories(["Local library opens new reading room","Community garden celebrates harvest","City transport expands bicycle parking","Celebrity movie premiere draws crowd"]));
payload.news.World=rec(stories(["Ceasefire talks resume in Geneva","Diplomats negotiate new treaty","Military delegation visits border","Sanctions debated in parliament","Missile tests prompt regional response","Ukraine officials discuss aid"]));
payload.news.Baltic=rec(stories(["Baltic airspace exercise announced"]));
payload.news.Nordic=rec(stories(["Nordic defence ministers meet"]));
payload.news.entertainment=rec(stories(["Celebrity movie premiere draws crowd"]));
payload.news.technology=rec(stories(["Semiconductor factory opens","Software firms release security patch","Smartphone manufacturer changes strategy"]));
draws=[];poll();
assert.strictEqual(nodes.temperature.textContent,"-2°C");
assert.strictEqual(nodes["market-list"].children.length,8);
assert.ok(nodes["market-list"].textContent.indexOf("OHLC gaps: 1")>=0);
assert.ok(nodes["market-list"].textContent.indexOf("No OHLC")>=0);
assert.strictEqual(draws.length,13); // 6 full x2 plus ANT x1; INTC has none.
assert.ok(draws.some(function(x){return x[4]==="#7ecba4";})&&draws.some(function(x){return x[4]==="#e78b91";}));
assert.strictEqual(links().length,7);
assert.ok(!links().some(function(n){return /celebrity/i.test(n.textContent);}));
assert.ok(links().some(function(n){return /Baltic/.test(n.textContent);})&&links().some(function(n){return /Nordic/.test(n.textContent);}));
setMix({geopolitics:70,technology:30});poll();
assert.strictEqual(links().filter(function(n){return /Semiconductor|Software|Smartphone/.test(n.textContent);}).length,2);
assert.strictEqual(links().length,7);
setMix({general:70,geopolitics:30});
payload.news.Top=rec(stories(["Local library opens new reading room","Celebrity movie premiere draws crowd"]));poll();
assert.strictEqual(links().length,7);assert.strictEqual(links().filter(function(n){return /library/.test(n.textContent);}).length,1);
setMix({entertainment:100});payload.news.entertainment=rec([]);payload.news.Top=rec(stories(["Local library opens new reading room"]));poll();
assert.strictEqual(links().length,0); // no substitution from zero-weight feeds
setMix({general:99});poll();assert.ok(nodes["news-list"].textContent.indexOf("invalid")>=0);
// Restore mix; stress long full headlines and measurable rotation.
setMix({general:100});var longTitles=[];
["Orchid","Granite","Harbour","Meadow","Museum","Library","Bridge"].forEach(function(s,i){longTitles.push(s+" "+Array(90).join(s+" ")+String(i));});
payload.news.Top=rec(stories(longTitles));
geometry=true;
// Stress pagination with greeting visible, during the dim hour, and long titles.
clock=Date.UTC(2026,11,28,4,30);tick();
assert.strictEqual(nodes.greeting.textContent,"Good morning");
assert.strictEqual(nodes.dashboard.style.opacity,"0.2");
[[1920,900],[1280,720],[960,540],[640,360]].forEach(function(size){
  sizes=size;win.innerWidth=size[0];win.innerHeight=size[1];poll();
  assert.strictEqual(nodes["market-list"].children.length,8);
  var got=allPages(),parts={};got.forEach(function(n){var key=n.title||n.textContent;parts[key]=(parts[key]||"")+n.textContent;});
  assert.strictEqual(Object.keys(parts).length,7);
  longTitles.forEach(function(title){assert.strictEqual(parts[title],title);});
  assert.strictEqual(nodes.greeting.textContent,"Good morning");
  console.log("PASS mock viewport, greeting & full rotating text "+size.join("x"));
});
geometry=false;sizes=[1920,900];win.innerWidth=1920;win.innerHeight=900;
clock=Date.UTC(2026,11,27,12);tick();
payload.config.watchlist[2]="ZZTEST";delete payload.markets.ANT;payload.markets.ZZTEST=rec({provider_symbol:"ANT",price:999},"mismatch");poll();
assert.ok(nodes["market-list"].children[2].textContent.indexOf("ZZTEST")>=0);
assert.ok(nodes["market-list"].children[2].textContent.indexOf("Unavailable")>=0);
assert.ok(nodes["market-list"].children[2].textContent.indexOf("999")<0);
// Local Tallinn winter offset: exact boundary seconds, midnight, morning.
function checkMode(utc,expected,opacity){
  clock=utc;tick();
  assert.strictEqual(doc.body.className,expected?"night":"");
  assert.strictEqual(doc.documentElement.className,expected?"night":"");
  assert.strictEqual(nodes.dashboard.style.opacity,expected?String(opacity):"");
}
checkMode(Date.UTC(2026,11,27,20,59,59),false);
checkMode(Date.UTC(2026,11,27,21),true,.2);
assert.strictEqual(nodes.clock.textContent,"23:00");
checkMode(Date.UTC(2026,11,27,22),true,.2);
checkMode(Date.UTC(2026,11,28,4,59,59),true,.2);
checkMode(Date.UTC(2026,11,28,5),false);
// Device in UTC-5: local 23:00 differs from Tallinn 23:00.
localOffsetMinutes=-300;
checkMode(Date.UTC(2026,11,27,21),false);
assert.strictEqual(nodes.clock.textContent,"23:00");
checkMode(Date.UTC(2026,11,28,3,59,59),false);
checkMode(Date.UTC(2026,11,28,4),true,.2);
assert.strictEqual(nodes.clock.textContent,"06:00");
checkMode(Date.UTC(2026,11,28,11,59,59),true,.2);
checkMode(Date.UTC(2026,11,28,12),false);
// Custom non-overnight schedule, brightness changes, equal-hour disable.
payload.config.night_start_hour=10;payload.config.night_end_hour=12;
payload.config.night_brightness_percent=35;poll();
checkMode(Date.UTC(2026,11,28,14,59,59),false);
checkMode(Date.UTC(2026,11,28,15),true,.35);
checkMode(Date.UTC(2026,11,28,17),false);
payload.config.night_start_hour=12;poll();checkMode(Date.UTC(2026,11,28,17),false);
payload.config.night_start_hour=23;payload.config.night_end_hour=7;
delete payload.config.night_brightness_percent;poll();
checkMode(Date.UTC(2026,11,28,4),true,.2);
payload.config.night_brightness_percent=20;poll();
localOffsetMinutes=120;
console.log("PASS local night schedule, exact start/end, midnight, distinct timezone, adjustable opacity, equal-hours disable and legacy fallback");
// Exact TV-local greeting boundaries, including overlap with the dim schedule.
function checkGreeting(utc,visible,dim){
  checkMode(utc,dim,.2);
  assert.strictEqual(nodes.greeting.textContent,visible?"Good morning":"");
  assert.strictEqual(nodes.top.className,visible?"top greeting-active":"top");
}
checkGreeting(Date.UTC(2026,11,28,3,59,59),false,true);
checkGreeting(Date.UTC(2026,11,28,4),true,true);
checkGreeting(Date.UTC(2026,11,28,4,59,59),true,true);
checkGreeting(Date.UTC(2026,11,28,5),true,false);
checkGreeting(Date.UTC(2026,11,28,6,59,59),true,false);
checkGreeting(Date.UTC(2026,11,28,7),false,false);
localOffsetMinutes=-300;
checkGreeting(Date.UTC(2026,11,28,4),false,true); // Tallinn 06:00, TV 23:00
assert.strictEqual(nodes.clock.textContent,"06:00");
checkGreeting(Date.UTC(2026,11,28,10,59,59),false,true);
checkGreeting(Date.UTC(2026,11,28,11),true,true);
checkGreeting(Date.UTC(2026,11,28,12),true,false);
checkGreeting(Date.UTC(2026,11,28,14),false,false);
payload.config.morning_start_hour=10;payload.config.morning_end_hour=11;poll();
checkGreeting(Date.UTC(2026,11,28,15),true,false);
checkGreeting(Date.UTC(2026,11,28,16),false,false);
payload.config.morning_start_hour=11;poll();
checkGreeting(Date.UTC(2026,11,28,16),false,false);
delete payload.config.morning_start_hour;delete payload.config.morning_end_hour;poll();
checkGreeting(Date.UTC(2026,11,28,11),true,true); // v2.1 fallback
payload.config.morning_start_hour=6;payload.config.morning_end_hour=9;poll();
localOffsetMinutes=120;
console.log("PASS greeting start/end seconds, night overlap, distinct TV timezone, custom interval, disable and legacy fallback");

clock=Date.UTC(2026,2,29,0,59);tick();assert.strictEqual(nodes.clock.textContent,"02:59");
clock=Date.UTC(2026,2,29,1);tick();assert.strictEqual(nodes.clock.textContent,"04:00");
clock=Date.UTC(2026,9,25,0,59);tick();assert.strictEqual(nodes.clock.textContent,"03:59");
clock=Date.UTC(2026,9,25,1);tick();assert.strictEqual(nodes.clock.textContent,"03:00");
clock=Date.UTC(2026,11,27,12,1);failing=true;poll();assert.ok(nodes.connection.textContent.indexOf("Connection failed")>=0);assert.strictEqual(nodes.temperature.textContent,"-2°C");
clock=Date.UTC(2026,11,28,12,1);poll();assert.ok(nodes["news-list"].textContent.indexOf("No recent headlines")>=0);assert.ok(nodes["weather-status"].textContent.indexOf("STALE")>=0);
if(process.argv[2]){
  payload=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));clock=payload.generated_at*1000+1000;failing=false;poll();
  var rows=nodes["market-list"].children;assert.strictEqual(rows.length,payload.config.watchlist.length);
  payload.config.watchlist.forEach(function(s,i){if(s==="GOODX")assert.ok(rows[i].textContent.indexOf("123.00")>=0);if(s==="BADX")assert.ok(rows[i].textContent.indexOf("Unavailable")>=0);});
  assert.ok(!nodes["market-list"].textContent.includes("ANT"));
}
console.log("PASS candles, missing OHLC, topic percentages, zero and scarce feeds, invalid mix, ticker identity, freshness, expiry, DST and rotation");
