/* Offline ES5 DOM/canvas simulation. Geometry is a mock, not Chrome. */
var fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
var root=path.join(__dirname,"..","public"),seed=JSON.parse(fs.readFileSync(path.join(root,"data.json"),"utf8")),script=fs.readFileSync(path.join(root,"app.js"),"utf8");
var clock=Date.UTC(2026,11,27,12),t=clock/1000-30,payload=seed,failing=false,intervals=[],nodes={},draws=[],sizes=[1920,900],geometry=false,localOffsetMinutes=120;
function Node(tag){this.tag=tag;this.children=[];this.className="";this._text="";this.style={};}
Object.defineProperty(Node.prototype,"firstChild",{get:function(){return this.children[0];}});
Object.defineProperty(Node.prototype,"textContent",{get:function(){return this._text+this.children.map(function(c){return c.textContent;}).join("");},set:function(v){this._text=String(v);this.children=[];}});
Node.prototype.appendChild=function(n){this.children.push(n);};
// Approximate monospace widths, including width checks for holiday fit.
function mockTier(){return Math.max(0,["","compact","dense","micro"].indexOf((nodes.dashboard||{}).className));}
function mockHolidayScale(node){return (parseFloat(node.style.fontSize)||100)/100;}
function mockCharWidth(){return [14,11,9,7.3][mockTier()];}
Object.defineProperty(Node.prototype,"clientWidth",{get:function(){
  if(this.className!=="holiday-message"){return 0;}
  var tier=mockTier();return Math.floor((sizes[0]-[52,30,20,12][tier])*.28-[12,8,6,4][tier]);
}});
Object.defineProperty(Node.prototype,"scrollWidth",{get:function(){
  if(this.className!=="holiday-message"){return 0;}
  var max=0;this.textContent.split(/\s+/).forEach(function(w){max=Math.max(max,w.length);});
  return this.style.wordWrap==="break-word"?this.clientWidth:Math.max(this.clientWidth,Math.ceil(max*mockCharWidth()*mockHolidayScale(this)));
}});
Node.prototype.removeChild=function(n){this.children.splice(this.children.indexOf(n),1);};
Node.prototype.getContext=function(){return {beginPath:function(){},moveTo:function(){},lineTo:function(){},stroke:function(){},fillRect:function(x,y,w,h){draws.push([x,y,w,h,this.fillStyle]);}};};
var doc={body:new Node("body"),documentElement:new Node("html"),getElementById:function(id){return nodes[id]||(nodes[id]=new Node("div"));},createElement:function(tag){return new Node(tag);}};
var win={innerWidth:1920,innerHeight:900,addEventListener:function(){}};
doc.getElementById("dashboard").getBoundingClientRect=function(){
  if(!geometry)return {top:0,bottom:500,height:500};
  // Approximate deliberately constrained whole-page geometry; verifies
  // pagination control flow, not the CSS engine's actual pixel measurements.
  var tier=["","compact","dense","micro"].indexOf(nodes.dashboard.className),rowH=[51,39,31,24][tier],base=[190,140,105,80][tier];
  if (nodes.greeting && nodes.greeting.textContent) {
    var holiday=nodes.greeting.firstChild && nodes.greeting.firstChild.className==="holiday-message";
    var greetingWidth=Math.max(8,Math.floor(holiday?nodes.greeting.firstChild.clientWidth/(mockCharWidth()*mockHolidayScale(nodes.greeting.firstChild)):(sizes[0]*.20-12)/mockCharWidth()));
    var greetingLength=nodes.greeting.textContent.length+(holiday?0:nodes.greeting.children.length?3:0);
    base += [12,10,8,6][tier]+Math.max(0,Math.ceil(greetingLength/greetingWidth)-1)*[27,22,18,15][tier];
  } // mock extra header wrap, not actual CSS measurement
  var rows=(nodes["market-list"]||{children:[]}).children.length,news=(nodes["news-list"]||{children:[]}).children,nh=0;
  var cols=(tier===3||news.length===1)?1:2,chars=Math.max(12,Math.floor((sizes[0]*.51/cols-20)/[10,9,8,7][tier]));
  for(var i=0;i<news.length;i+=cols){
    var h=0;for(var j=i;j<Math.min(i+cols,news.length);j++){h=Math.max(h,Math.ceil(news[j].textContent.length/chars)*[24,21,18,16][tier]+16);}nh+=h;
  }
  return {top:0,bottom:base+Math.max(rows*rowH,nh),height:base+Math.max(rows*rowH,nh)};
};
function FakeDate(ms){
  var d=new Date(typeof ms==="undefined"?clock:ms);
  // A null offset lets Node's native TZ rules exercise real DST transitions.
  if(localOffsetMinutes!==null){
    ["Hours","Minutes","Seconds","FullYear","Month","Date"].forEach(function(part){
      d["get"+part]=function(){return new Date(d.getTime()+localOffsetMinutes*60000)["getUTC"+part]();};
    });
  }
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
assert.strictEqual(nodes.greeting.textContent,"Good morning!");
assert.strictEqual(nodes.greeting.children[0].src,"sun.png");
assert.strictEqual(nodes.dashboard.style.opacity,"0.2");
[[1920,900],[1280,720],[1024,540],[960,540],[640,360]].forEach(function(size){
  sizes=size;win.innerWidth=size[0];win.innerHeight=size[1];poll();
  assert.strictEqual(nodes["market-list"].children.length,8);
  var got=allPages(),parts={};got.forEach(function(n){var key=n.title||n.textContent;parts[key]=(parts[key]||"")+n.textContent;});
  assert.strictEqual(Object.keys(parts).length,7);
  longTitles.forEach(function(title){assert.strictEqual(parts[title],title);});
  assert.strictEqual(nodes.greeting.textContent,"Good morning!");
  console.log("PASS mock viewport, greeting & full rotating text "+size.join("x"));
});
// Stress the same viewport paths during the 2030 holiday collision.
var originalT=t,originalNews=payload.news.Top;
clock=Date.UTC(2030,10,10,4);t=clock/1000-30;
payload.news.Top=rec(stories(longTitles));
[[1920,900],[1280,720],[1024,540],[960,540],[640,360]].forEach(function(size){
  sizes=size;win.innerWidth=size[0];win.innerHeight=size[1];
  ["Head isadepäeva!","Head mardipäeva!"].forEach(function(message,i){
    clock=Date.UTC(2030,10,10,4,0,i*15);tick();poll();
    assert.strictEqual(nodes.greeting.textContent,message);
    assert.strictEqual(nodes["market-list"].children.length,8);
    var parts={};allPages().forEach(function(n){var key=n.title||n.textContent;parts[key]=(parts[key]||"")+n.textContent;});
    longTitles.forEach(function(title){assert.strictEqual(parts[title],title);});
  });
  console.log("PASS mock holiday collision & full rotating headlines "+size.join("x"));
});
// Test the specific long holiday message across all requested sizes.
clock=Date.UTC(2027,7,20,4);t=clock/1000-30;payload.news.Top=rec(stories(longTitles));
[[1920,900],[1280,720],[1024,540],[960,540],[640,360]].forEach(function(size){
  sizes=size;win.innerWidth=size[0];win.innerHeight=size[1];tick();poll();
  var message=nodes.greeting.firstChild;
  assert.strictEqual(message.textContent,"Head taasiseseisvumispäeva!");
  assert.strictEqual(message.style.wordWrap,"normal");
  assert.ok(message.scrollWidth<=message.clientWidth);
  assert.ok(nodes.top.className.indexOf("holiday-active")>=0);
  assert.strictEqual(nodes["market-list"].children.length,8);
  var parts={};allPages().forEach(function(n){var key=n.title||n.textContent;parts[key]=(parts[key]||"")+n.textContent;});
  longTitles.forEach(function(title){assert.strictEqual(parts[title],title);});
  console.log("PASS mock unbroken long holiday word & headlines "+size.join("x"));
});
// Check measured font reduction, fallback for exceptionally long custom words,
// and restoring the ordinary greeting when the date changes.
var holidayList=payload.config.holiday_greetings;
payload.config.holiday_greetings=[{date:"08-20",message:"Head "+Array(81).join("x")}];poll();
assert.strictEqual(nodes.greeting.firstChild.style.fontSize,"65%");
assert.strictEqual(nodes.greeting.firstChild.style.wordWrap,"break-word");
payload.config.holiday_greetings=holidayList;poll();
clock=Date.UTC(2027,7,21,4);tick();assert.strictEqual(nodes.greeting.textContent,"Good morning!");
assert.strictEqual(nodes.greeting.firstChild.src,"sun.png");
assert.strictEqual(nodes.greeting.firstChild.style.fontSize,undefined);
assert.strictEqual(nodes.top.className,"top greeting-active");
t=originalT;payload.news.Top=originalNews;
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
  assert.strictEqual(nodes.greeting.textContent,visible?"Good morning!":"");
  assert.strictEqual(nodes.greeting.children.length,visible?1:0);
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
// Test all calendar families across years. Local times derived from fake
// offset first, then native timezone engine below. Reset time after fixtures.
function holidayAt(y,m,d,h,min,sec,expected){
  clock=Date.UTC(y,m-1,d,h,min,sec)-localOffsetMinutes*60000;tick();
  assert.strictEqual(nodes.greeting.textContent,expected,[y,m,d,h,min,sec].join("-"));
  assert.strictEqual(nodes.greeting.children.length,expected?1:0);
  if(expected){assert.strictEqual(nodes.greeting.firstChild.className,expected==="Good morning!"?"greeting-sun":"holiday-message");}
}
localOffsetMinutes=120;
holidayAt(2024,11,10,5,59,59,"");
holidayAt(2024,11,10,6,0,0,"Head isadepäeva!");
assert.strictEqual(nodes.dashboard.style.opacity,"0.2");
holidayAt(2024,11,10,6,0,14,"Head isadepäeva!");
holidayAt(2024,11,10,6,0,15,"Head mardipäeva!");
holidayAt(2024,11,10,6,0,30,"Head isadepäeva!");
holidayAt(2024,11,10,9,0,0,"");
holidayAt(2030,11,10,6,0,0,"Head isadepäeva!");
holidayAt(2030,11,10,6,0,15,"Head mardipäeva!");
holidayAt(2025,11,9,6,0,0,"Head isadepäeva!");
holidayAt(2025,11,10,6,0,0,"Head mardipäeva!");
holidayAt(2026,11,8,6,0,0,"Head isadepäeva!");
holidayAt(2024,5,12,6,0,0,"Head emadepäeva!");
holidayAt(2026,5,10,6,0,0,"Head emadepäeva!");
holidayAt(2027,5,9,6,0,0,"Head emadepäeva!");
[[2024,3,29,3,31,5,19,2,13],[2026,4,3,4,5,5,24,2,17],[2027,3,26,3,28,5,16,2,9]].forEach(function(a){
  holidayAt(a[0],a[1],a[2],6,0,0,"Rahulikku suurt reedet!");
  holidayAt(a[0],a[3],a[4],6,0,0,"Häid lihavõttepühi!");
  holidayAt(a[0],a[5],a[6],6,0,0,"Häid nelipühi!");
  holidayAt(a[0],a[7],a[8],6,0,0,"Head vastlapäeva!");
});
holidayAt(2026,12,24,6,0,0,"Rahulikku jõululaupäeva!");
holidayAt(2026,12,25,6,0,0,"Häid jõule!");
holidayAt(2026,12,31,6,0,0,"Good morning!");
holidayAt(2027,1,1,6,0,0,"Head uut aastat!");
holidayAt(2027,1,2,6,0,0,"Good morning!");
// Tallinn clock may show Jan 1 while the local device still shows Dec 31.
localOffsetMinutes=-300;
holidayAt(2026,12,31,6,0,0,"Good morning!");
holidayAt(2027,1,1,6,0,0,"Head uut aastat!");
// Config edits/disabled set; custom date and fifth weekday that doesn't exist.
var savedHolidays=payload.config.holiday_greetings;
payload.config.holiday_greetings=[{date:"02-29",message:"Leap"},{date:"02:sun:5",message:"Fifth"}];poll();
holidayAt(2024,2,29,6,0,0,"Leap");
holidayAt(2025,2,28,6,0,0,"Good morning!");
payload.config.holiday_greetings=[];poll();
holidayAt(2027,1,1,6,0,0,"Good morning!");
payload.config.holiday_greetings=savedHolidays;poll();
console.log("PASS multi-year holidays, Eastern European civil dates, priority & 15-second collision, year rollover, editable list");
// Native TZ tests: process-only TZ change, never change the TV/system settings.
var prevTZ=process.env.TZ;
localOffsetMinutes=null;
process.env.TZ="Europe/Tallinn";
function nativeAt(utc,visible,dim,display,expected){
  clock=utc;tick();
  assert.strictEqual(nodes.clock.textContent,display);
  assert.strictEqual(nodes.greeting.textContent,visible?(expected||"Good morning!"):"");
  assert.strictEqual(nodes.dashboard.style.opacity,dim?"0.2":"");
}
assert.strictEqual(new Date(Date.UTC(2026,2,29,0)).getTimezoneOffset(),-120);
assert.strictEqual(new Date(Date.UTC(2026,2,29,1)).getTimezoneOffset(),-180);
nativeAt(Date.UTC(2026,2,28,20,59,59),false,false,"22:59");
nativeAt(Date.UTC(2026,2,28,21),false,true,"23:00");
nativeAt(Date.UTC(2026,2,29,0,59,59),false,true,"02:59");
nativeAt(Date.UTC(2026,2,29,1),false,true,"04:00");
nativeAt(Date.UTC(2026,2,29,2,59,59),false,true,"05:59");
nativeAt(Date.UTC(2026,2,29,3),true,true,"06:00");
nativeAt(Date.UTC(2026,2,29,4),true,false,"07:00");
nativeAt(Date.UTC(2026,2,29,6),false,false,"09:00");
nativeAt(Date.UTC(2026,2,29,19,59,59),false,false,"22:59");
nativeAt(Date.UTC(2026,2,29,20),false,true,"23:00");
assert.strictEqual(new Date(Date.UTC(2026,9,25,0)).getTimezoneOffset(),-180);
assert.strictEqual(new Date(Date.UTC(2026,9,25,1)).getTimezoneOffset(),-120);
nativeAt(Date.UTC(2026,9,24,20),false,true,"23:00");
nativeAt(Date.UTC(2026,9,25,0,59,59),false,true,"03:59");
nativeAt(Date.UTC(2026,9,25,1),false,true,"03:00");
nativeAt(Date.UTC(2026,9,25,3,59,59),false,true,"05:59");
nativeAt(Date.UTC(2026,9,25,4),true,true,"06:00");
nativeAt(Date.UTC(2026,9,25,5),true,false,"07:00");
nativeAt(Date.UTC(2026,9,25,7),false,false,"09:00");
nativeAt(Date.UTC(2027,2,28,3),true,true,"06:00","Häid lihavõttepühi!");
nativeAt(Date.UTC(2027,2,28,4),true,false,"07:00","Häid lihavõttepühi!");
nativeAt(Date.UTC(2027,2,28,6),false,false,"09:00");
// Real device timezone distinct from Tallinn and DST moves on different dates.
process.env.TZ="America/New_York";
assert.strictEqual(new Date(Date.UTC(2026,2,8,6,59,59)).getTimezoneOffset(),300);
assert.strictEqual(new Date(Date.UTC(2026,2,8,7)).getTimezoneOffset(),240);
nativeAt(Date.UTC(2026,2,8,3,59,59),false,false,"05:59"); // device 22:59 previous day
nativeAt(Date.UTC(2026,2,8,4),false,true,"06:00"); // device 23:00
nativeAt(Date.UTC(2026,2,8,6,59,59),false,true,"08:59");
nativeAt(Date.UTC(2026,2,8,7),false,true,"09:00");
nativeAt(Date.UTC(2026,2,8,10),true,true,"12:00");
nativeAt(Date.UTC(2026,2,8,11),true,false,"13:00");
nativeAt(Date.UTC(2026,2,8,13),false,false,"15:00");
assert.strictEqual(new Date(Date.UTC(2026,10,1,5,59,59)).getTimezoneOffset(),240);
assert.strictEqual(new Date(Date.UTC(2026,10,1,6)).getTimezoneOffset(),300);
nativeAt(Date.UTC(2026,10,1,3),false,true,"05:00");
nativeAt(Date.UTC(2026,10,1,5,59,59),false,true,"07:59");
nativeAt(Date.UTC(2026,10,1,6),false,true,"08:00");
nativeAt(Date.UTC(2026,10,1,11),true,true,"13:00");
nativeAt(Date.UTC(2026,10,1,12),true,false,"14:00");
nativeAt(Date.UTC(2026,10,1,14),false,false,"16:00");
if(prevTZ===undefined){delete process.env.TZ;}else{process.env.TZ=prevTZ;}
localOffsetMinutes=120;
console.log("PASS native Europe/Tallinn and America/New_York spring/fall DST, independent Tallinn clock, night/greeting boundaries & Easter");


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
