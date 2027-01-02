// 饮品号码本助手 · 后端（QuickJS / V5 脚本）v1.01.0
import * as std from "qjs:std";
const SET_PATH = "/data/drink-helper.json";
let menusCache = null;
function readMenus() {
  if (!menusCache) menusCache = readJson(MENU_PATH, { versions: {}, menus: {} });
  if (!menusCache.versions) menusCache.versions = {};
  if (!menusCache.menus) menusCache.menus = {};
  return menusCache;
}
function writeMenus(o) {
  menusCache = o;
  writeJson(MENU_PATH, o);
  return o;
}
function readSettings() {
  try {
    const txt = std.loadFile(SET_PATH);
    if (!txt) return {};
    const o = JSON.parse(txt);
    return (o && typeof o === "object") ? o : {};
  } catch (e) { return {}; }
}
function writeSettings(o) {
  const f = std.open(SET_PATH, "w");
  f.puts(JSON.stringify(o));
  f.close();
  return o;
}
const MENU_PATH = "/data/menus.json";
const EXPORT_PATH = "/data/export.json";
function readJson(p, def) {
  try {
    const txt = std.loadFile(p);
    if (!txt) return def;
    const o = JSON.parse(txt);
    return (o === null || o === undefined) ? def : o;
  } catch (e) { return def; }
}
function writeJson(p, o) {
  const f = std.open(p, "w");
  f.puts(JSON.stringify(o));
  f.close();
  return o;
}
const PKG = "com.drink.numberbook";
const RAW = "https://raw.githubusercontent.com/llllfish/drink-numberbook-data/main/";
const MIRRORS = [
  "https://cdn.jsdelivr.net/gh/llllfish/drink-numberbook-data@main/",
  "https://fastly.jsdelivr.net/gh/llllfish/drink-numberbook-data@main/",
  "https://gcore.jsdelivr.net/gh/llllfish/drink-numberbook-data@main/",
  "https://cdn.statically.io/gh/llllfish/drink-numberbook-data/main/",
  "https://raw.githubusercontent.com/llllfish/drink-numberbook-data/main/"
];

let target = null;
let server = null;
let lastMenuOk = null;
let importJob = null;
let memMenuVers = {};

// ---- 手写 UTF-8（QuickJS 宿主未必有 TextEncoder/TextDecoder）----
function utf8Bytes(s) {
  const out = [];
  let i = 0;
  for (; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      const c2 = s.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
      out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}
function utf8Text(b) {
  const a = Array.isArray(b) ? b : Array.from(b || []);
  let out = "", i = 0;
  while (i < a.length) {
    const c = a[i];
    if (c < 0x80) { out += String.fromCharCode(c); i += 1; }
    else if (c >= 0xE0) {
      const cp = ((c & 15) << 12) | ((a[i + 1] & 63) << 6) | (a[i + 2] & 63);
      out += String.fromCharCode(cp); i += 3;
    } else {
      const cp = ((c & 31) << 6) | (a[i + 1] & 63);
      out += String.fromCharCode(cp); i += 2;
    }
  }
  return out;
}

function send(host, obj) {
  if (!target) throw new Error("还没选择设备");
  host.interconnect.sendQaicMessage(target, PKG, JSON.stringify(obj));
}

export function onLoad(host) {
  try {
    if (!server) server = host.httpServer.start({ port: 0, bindAllInterfaces: false });
  } catch (e) {
    server = null;
  }
}

export function onWebRequest(method, payload, host) {
  if (method === "devices.list") return host.device.getConnectedDeviceList();

  if (method === "devices.use") {
    const addr = payload && payload.addr;
    const online = host.device.getConnectedDeviceList();
    if (!online.some(d => d.addr === addr)) throw new Error("设备不可用，请检查连接和授权");
    target = addr;
    host.register.registerInterconnectRecv(addr, PKG);
    return { addr, pkg: PKG };
  }
  if (method === "qa.open") {
    // 让手表自己打开快应用的「连接同步」页
    const addr = payload && payload.addr || target;
    const page = (payload && payload.page) || "connect";
    if (!addr) throw new Error("还没有选择设备");
    const list = host.thirdpartyapp.getThirdpartyAppList(addr);
    const app = (list || []).find(a => a && a.packageName === PKG);
    if (!app) throw new Error("手表上没有安装「饮品号码本」(" + PKG + ")");
    host.thirdpartyapp.launchQa(addr, app, page);
    return { ok: true, page };
  }
  if (method === "watch.send") {
    if (!payload || typeof payload.data !== "object") throw new Error("data 必须是对象");
    send(host, payload.data);
    return { sent: true };
  }
  if (method === "settings.get") return readSettings();
  if (method === "settings.set") {
    const cur = readSettings();
    const patch = (payload && typeof payload === "object") ? payload : {};
    Object.keys(patch).forEach((k) => { cur[k] = patch[k]; });
    return writeSettings(cur);
  }
  if (method === "diag") {
    let ok = false;
    let err = "";
    try {
      writeJson("/data/diag.json", { t: Date.now() });
      const back = readJson("/data/diag.json", null);
      ok = !!(back && back.t);
      if (!ok) err = "读回为空";
    } catch (e) { err = String(e && e.message || e); }
    return { storageOk: ok, err: err };
  }
  if (method === "menus.get") {
    const st = readMenus();
    const vs = {};
    Object.keys(st.versions || {}).forEach((k) => { vs[k] = st.versions[k]; });
    Object.keys(memMenuVers).forEach((k) => { if ((memMenuVers[k] || 0) > (vs[k] || 0)) vs[k] = memMenuVers[k]; });
    return { versions: vs, menus: st.menus || {} };
  }
  if (method === "export.native") {
    const recs = (payload && payload.records) || [];
    const out = { ok: true, schema: 1, app: "drink-numberbook", exportedAt: new Date().toISOString(), records: recs };
    const txt = JSON.stringify(out, null, 1);
    const bytes = utf8Bytes(txt);
    const d = new Date();
    const nm = "drink-records-" + d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2) + ".json";
    const session = host.dialog.saveFileStart({ multiple: false, extensions: ["json"], defaultDirectory: "", defaultFileName: nm });
    try {
      for (let off = 0; off < bytes.length; off += 65536) host.dialog.saveFileWriteChunk(session.sessionId, bytes.subarray(off, off + 65536));
      host.dialog.saveFileFinish(session.sessionId);
      return { ok: true, name: session.name || nm, count: recs.length };
    } catch (e) {
      try { host.dialog.saveFileAbort(session.sessionId); } catch (e2) {}
      throw e;
    }
  }
  if (method === "import.native") {
    if (!target) throw new Error("还没连接手表");
    const file = host.dialog.pickFile({ read: true, copyTo: null }, { multiple: false, extensions: ["json"], defaultDirectory: "", defaultFileName: "" });
    if (!file || !file.name) return { ok: false, canceled: true };
    let data = null;
    try { data = JSON.parse(utf8Text(file.data)); } catch (e) { return { ok: false, error: "文件不是合法 JSON" }; }
    const recs = Array.isArray(data) ? data : (data && data.records) || [];
    const clean = [];
    recs.forEach((r) => {
      if (!r) return;
      const cup = String(r.cup === undefined || r.cup === null ? "" : r.cup).replace(/[^0-9]/g, "");
      const drink = String(r.drink || "").trim();
      if (!cup || !drink) return;
      clean.push({ cup: cup, brand: r.brand === "hx" ? "hx" : "lk", drink: drink, date: String(r.date || "") });
    });
    if (!clean.length) return { ok: false, error: "文件里没有可导入的记录" };
    importJob = { total: clean.length, acked: 0, ts: Date.now() };
    clean.forEach((r, i) => {
      try {
        const o = { type: "add", reqId: "imp" + i, cup: r.cup, brand: r.brand, drink: r.drink };
        if (r.date) o.date = r.date;
        send(host, o);
      } catch (e) {}
    });
    return { ok: true, total: clean.length, name: file.name };
  }
  if (method === "import.state") {
    const jb = importJob || { total: 0, acked: 0 };
    return { total: jb.total, acked: Math.min(jb.acked, jb.total) };
  }
  if (method === "export.save") {
    const recs = (payload && payload.records) || [];
    const out = { ok: true, schema: 1, app: "drink-numberbook", exportedAt: new Date().toISOString(), records: recs };
    writeJson(EXPORT_PATH, out);
    return { count: recs.length };
  }
  if (method === "open.page") {
    if (!server) server = host.httpServer.start({ port: 0, bindAllInterfaces: false });
    const pg = (payload && payload.page) === "import" ? "import" : "export";
    const url = server.url.replace(/\/$/, "") + "/" + pg;
    try {
      host.browser.open({ url, title: pg === "import" ? "导入记录" : "导出记录", userAgent: null, interceptPrefixes: [], closeOnIntercept: false, ephemeral: true, width: null, height: null });
    } catch (e) {
      host.dialog.openUrl(url);
    }
    return { url };
  }
  if (method === "open.url") {
    const u = payload && payload.url;
    if (!u || typeof u !== "string") throw new Error("url required");
    try {
      host.browser.open({ url: u, title: "饮品号码本", userAgent: null, interceptPrefixes: [], closeOnIntercept: false, ephemeral: true, width: null, height: null });
    } catch (e) { host.dialog.openUrl(u); }
    return { ok: true };
  }
  if (method === "sync.open") {
    if (!server) server = host.httpServer.start({ port: 0, bindAllInterfaces: false });
    const v = (payload && payload.versions) ? ("?v=" + encodeURIComponent(String(payload.versions))) : "";
    const url = server.url.replace(/\/$/, "") + "/sync" + v;
    try {
      host.browser.open({ url, title: "更新饮品菜单", userAgent: null, interceptPrefixes: [], closeOnIntercept: false, ephemeral: true, width: null, height: null });
    } catch (e) {
      host.dialog.openUrl(url);
    }
    return { url };
  }
  throw new Error("未知方法: " + method);
}

export function onEvent(kind, event, host) {
  if (kind === "device-action") {
    if (event && event.action === "disconnected" && event.addr === target) target = null;
    host.emit("devices.changed", null);
    return;
  }
  if (kind !== "interconnect-message") return;
  if (event.addr !== target || event.pkgName !== PKG) return;
  let msg = null;
  try {
    msg = JSON.parse(event.payloadText);
  } catch (e) {
    msg = null;
  }
  // 有些链路会把 JSON 再包一层引号，这里宽容处理
  if (typeof msg === "string") {
    try { msg = JSON.parse(msg); } catch (e2) { msg = null; }
  }
  if (!msg || typeof msg !== "object" || !msg.type) {
    host.emit("watch.raw", { text: String(event.payloadText).slice(0, 300) });
    return;
  }
  if (msg.type === "menuOk") {
    lastMenuOk = { brand: msg.brand || "", version: msg.version || 0, ok: msg.ok !== false, ts: Date.now() };
    if (msg.ok !== false && msg.brand && msg.brand !== "all") {
      if ((msg.version || 0) > (memMenuVers[msg.brand] || 0)) memMenuVers[msg.brand] = msg.version || 0;
    }
    try {
      const store = readMenus();
      if (msg.brand === "all") store.versions = {};
      else if (msg.ok !== false && msg.brand) store.versions[msg.brand] = msg.version || 0;
      writeMenus(store);
    } catch (e) {}
    try { host.emit("menu.ok", lastMenuOk); } catch (e) {}
  }
  if (msg.type === "added" && importJob) {
    if (msg.ok !== false) importJob.acked += 1;
  }
  host.emit("watch.message", msg);
}

const SYNC_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>更新饮品菜单</title>
<style>
body{margin:0;padding:20px;background:#111;color:#eee;font:16px system-ui}
h1{font-size:18px;margin:0 0 12px}
pre{white-space:pre-wrap;word-break:break-all;font-size:14px;line-height:1.6;background:#1c1c1c;padding:12px;border-radius:10px;min-height:60px}
.ok{color:#4FF0D0}.bad{color:#ff8a8a}
</style></head><body>
<h1>更新饮品菜单</h1>
<pre id="log"></pre>
<script src="/sync.js"></script>
</body></html>`;

const SYNC_JS = `
var MIRRORS=${JSON.stringify(MIRRORS)};
var logEl=document.getElementById('log');
function log(s,cls){var sp=document.createElement('span');if(cls)sp.className=cls;sp.textContent=s;logEl.appendChild(sp);logEl.appendChild(document.createTextNode(String.fromCharCode(10)))}
window.onerror=function(m,u,l){log('脚本错误: '+m+' @'+l,'bad')};
var watchV={};
var q=(location.search||'').replace(/^[?]v=/,'');
q.split(',').forEach(function(p){var a=p.split(encodeURIComponent(':'));if(a.length===2)watchV[decodeURIComponent(a[0])]=parseInt(a[1]||'0',10)||0});
async function run(){
  try{
    try{
      var sv=await (await fetch('/sync/versions?ts='+Date.now())).json();
      if(sv&&sv.versions){ Object.keys(sv.versions).forEach(function(k){ var x=parseInt(sv.versions[k]||0,10)||0; if(x>(watchV[k]||0)) watchV[k]=x; }); }
      log('本地已确认版本: '+JSON.stringify(sv&&sv.versions||{}));
    }catch(e){}
    log('读取 index.json …');
    var RAW=null, idx=null, lastErr='';
    for(var mi=0; mi<MIRRORS.length; mi++){
      var base=MIRRORS[mi];
      try{
        var ctl=new AbortController();
        var tm=setTimeout(function(){ctl.abort()},8000);
        var r0=await fetch(base+'index.json?ts='+Date.now(),{signal:ctl.signal});
        clearTimeout(tm);
        if(!r0.ok) throw new Error('HTTP '+r0.status);
        idx=await r0.json();
        RAW=base;
        log('镜像可用: '+base.split('/')[2],'ok');
        break;
      }catch(e){ lastErr=(e&&e.message||e)+''; }
    }
    if(!RAW||!idx){ log('所有镜像都取不到 index.json：'+lastErr,'bad'); return }
    var need=[];
    idx.brands.forEach(function(b){
      var wv=watchV[b.id]||0, gv=b.version||0;
      log(b.name+'：手表 v'+wv+' / 仓库 v'+gv,(gv>wv?'ok':''));
      if(gv>wv) need.push(b);
    });
    if(!need.length){
      log('已是最新版本，无需更新','ok');
      var fb=document.createElement('button');
      fb.textContent='强制重新推送一次';
      fb.style.cssText='margin-top:12px;padding:10px 16px;border-radius:10px;border:0;background:#0E9E86;color:#fff;font-size:15px';
      fb.onclick=function(){ fb.disabled=true; fb.textContent='正在推送…'; need=idx.brands.slice(); pushAll(); };
      document.body.appendChild(fb);
      window.__force=function(){ need=idx.brands.slice(); return pushAll(); };
      return;
    }
    async function pushAll(){
    var menus={};
    for(var i=0;i<need.length;i++){
      var b=need[i];
      log('拉取 '+b.name+' 菜单 …');
      var m=await (await fetch(RAW+b.file+'?ts='+Date.now())).json();
      menus[b.id]=m;
      var n=0;(m.categories||[]).forEach(function(c){n+=(c.items||[]).length});
      log('  '+b.name+' v'+(m.version||0)+' · '+n+' 款','ok');
    }
    log('回传给插件 …');
    var r=await fetch('/sync/data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({menus:menus})});
    if(!r.ok){ log('回传失败 '+r.status,'bad'); return; }
    log('已发给插件，等待手表回执 …');
    var ack=null;
    var t0=Date.now();
    for(var k=0;k<12;k++){
      await new Promise(function(res){setTimeout(res,500)});
      var st=await (await fetch('/sync/state?ts='+Date.now())).json();
      if(st && st.menuOk && st.menuOk.ok && st.menuOk.ts>=t0-1000){ ack=st.menuOk; break; }
    }
    if(ack){ log('手表已保存菜单：'+ack.brand+' v'+ack.version,'ok'); log('完成，可关闭本页','ok'); }
    else { log('手表没有回执：请确认手表快应用还开着「连接同步」页，再重试一次','bad'); }
    }
    await pushAll();
  }catch(e){
    log('失败: '+(e&&e.message||e),'bad');
  }
}
run();
`;


const EXPORT_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>导出记录</title><style>body{margin:0;padding:16px;background:#111;color:#eee;font:15px system-ui}h3{margin:0 0 10px}textarea{width:100%;height:42vh;background:#1c1c1c;color:#eee;border:1px solid #333;border-radius:8px;font:12px monospace}button{font:inherit;margin:10px 8px 0 0;padding:10px 16px;border-radius:10px;border:0;background:#0E9E86;color:#fff}#s{display:block;margin-top:10px;color:#4FF0D0}</style></head><body><h3>导出记录</h3><textarea id="t" readonly></textarea><div><button id="c">复制 JSON</button><button id="d">下载 .json</button></div><span id="s"></span><script src="/export.js"></script></body></html>`;

const EXPORT_JS = `
var t=document.getElementById('t'),s=document.getElementById('s');
fetch('/export/data?ts='+Date.now()).then(function(r){return r.json()}).then(function(j){
  if(!j||j.ok===false){s.textContent=(j&&j.error)||'没有数据';return}
  var txt=JSON.stringify(j,null,1);
  t.value=txt;
  s.textContent='共 '+(j.records||[]).length+' 条记录';
  document.getElementById('c').onclick=function(){
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){s.textContent='已复制到剪贴板'},function(){s.textContent='复制失败，请手动全选复制'});
    }else{ t.focus();t.select();s.textContent='已全选，请长按复制'; }
  };
  document.getElementById('d').onclick=function(){
    var a=document.createElement('a');
    a.href='data:application/json;charset=utf-8,'+encodeURIComponent(txt);
    a.download='drink-records-'+new Date().toISOString().slice(0,10)+'.json';
    document.body.appendChild(a);a.click();
  };
}).catch(function(e){s.textContent='失败: '+e.message});
`;

const IMPORT_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>导入记录</title><style>body{margin:0;padding:16px;background:#111;color:#eee;font:15px system-ui}h3{margin:0 0 10px}textarea{width:100%;height:36vh;background:#1c1c1c;color:#eee;border:1px solid #333;border-radius:8px;font:12px monospace}button{font:inherit;margin:10px 8px 0 0;padding:10px 16px;border-radius:10px;border:0;background:#0E9E86;color:#fff}pre{white-space:pre-wrap;font-size:13px;background:#1c1c1c;padding:10px;border-radius:8px;min-height:40px}</style></head><body><h3>导入记录</h3><textarea id="t" placeholder="把导出的 JSON 粘贴到这里，或点下面选择文件"></textarea><div><input type="file" id="f" accept=".json,application/json" style="display:none"><button id="p">选择文件</button><button id="g">导入到手表</button></div><pre id="s"></pre><script src="/import.js"></script></body></html>`;

const IMPORT_JS = `
var t=document.getElementById('t'),s=document.getElementById('s');
function log(x){s.textContent+=x+String.fromCharCode(10)}
window.onerror=function(m,u,l){log('脚本错误: '+m+' @'+l)};
document.getElementById('p').onclick=function(){document.getElementById('f').click()};
document.getElementById('f').onchange=function(){
  var f=this.files&&this.files[0]; if(!f)return;
  var rd=new FileReader();
  rd.onload=function(){t.value=String(rd.result);log('已读入文件 '+f.name)};
  rd.readAsText(f);
};
document.getElementById('g').onclick=function(){
  var txt=(t.value||'').trim();
  if(!txt){log('请先粘贴或选择文件');return}
  var j;
  try{ j=JSON.parse(txt) }catch(e){ log('不是合法 JSON: '+e.message); return }
  var recs=Array.isArray(j)?j:(j&&j.records)||[];
  if(!recs.length){ log('文件里没有 records'); return }
  log('开始导入 '+recs.length+' 条 …');
  fetch('/import/data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({records:recs})})
  .then(function(r){return r.json()}).then(function(res){
    if(!res||!res.ok){ log('失败: '+((res&&res.error)||'')); return }
    log('已发给手表 '+res.total+' 条，等待确认 …');
    var n=0;
    var tm=setInterval(function(){
      n++;
      fetch('/import/state?ts='+Date.now()).then(function(r){return r.json()}).then(function(st){
        log('  手表已确认 '+st.acked+'/'+st.total);
        if(st.acked>=st.total||n>=60){ clearInterval(tm); log(st.acked>=st.total?'导入完成，可关闭本页':'部分记录没有回执，请检查手表快应用是否还开着'); }
      });
    },800);
  });
};
`;

export function onHttpRequest(serverId, request, host) {
  const json = (status, obj) => ({
    status,
    headers: [{ name: "Content-Type", value: "application/json; charset=utf-8" }],
    body: utf8Bytes(JSON.stringify(obj)),
  });
  try {
    const htmlRes = (h) => ({ status: 200, headers: [{ name: "Content-Type", value: "text/html; charset=utf-8" }], body: utf8Bytes(h) });
    const jsRes = (j) => ({ status: 200, headers: [{ name: "Content-Type", value: "application/javascript; charset=utf-8" }], body: utf8Bytes(j) });
    if (request.method === "GET" && request.path === "/export") return htmlRes(EXPORT_HTML);
    if (request.method === "GET" && request.path === "/export.js") return jsRes(EXPORT_JS);
    if (request.method === "GET" && request.path === "/export/data") {
      const ex = readJson(EXPORT_PATH, null);
      if (!ex) return json(200, { ok: false, error: "先在插件里点一次「导出记录」" });
      return json(200, Object.assign({ ok: true }, ex));
    }
    if (request.method === "GET" && request.path === "/import") return htmlRes(IMPORT_HTML);
    if (request.method === "GET" && request.path === "/import.js") return jsRes(IMPORT_JS);
    if (request.method === "GET" && request.path === "/import/state") {
      const jb = importJob || { total: 0, acked: 0 };
      return json(200, { total: jb.total, acked: Math.min(jb.acked, jb.total) });
    }
    if (request.method === "POST" && request.path === "/import/data") {
      const data = JSON.parse(utf8Text(request.body) || "{}");
      const recs = Array.isArray(data.records) ? data.records : [];
      if (!target) return json(200, { ok: false, error: "还没连接手表" });
      const clean = [];
      recs.forEach((r) => {
        if (!r) return;
        const cup = String(r.cup === undefined || r.cup === null ? "" : r.cup).replace(/[^0-9]/g, "");
        const drink = String(r.drink || "").trim();
        if (!cup || !drink) return;
        clean.push({ cup, brand: r.brand === "hx" ? "hx" : "lk", drink, date: String(r.date || "") });
      });
      if (!clean.length) return json(200, { ok: false, error: "没有可导入的记录（需要 cup 和 drink）" });
      importJob = { total: clean.length, acked: 0, ts: Date.now() };
      clean.forEach((r, i) => {
        try {
          const o = { type: "add", reqId: "imp" + i, cup: r.cup, brand: r.brand, drink: r.drink };
          if (r.date) o.date = r.date;
          send(host, o);
        } catch (e) {}
      });
      return json(200, { ok: true, total: clean.length });
    }
    if (request.method === "GET" && request.path === "/sync/versions") {
      const stv = readMenus();
      const vs = {};
      Object.keys(stv.versions || {}).forEach((k) => { vs[k] = stv.versions[k]; });
      Object.keys(memMenuVers).forEach((k) => { if ((memMenuVers[k] || 0) > (vs[k] || 0)) vs[k] = memMenuVers[k]; });
      return json(200, { versions: vs });
    }
    if (request.method === "GET" && request.path === "/sync/state") {
      return json(200, { menuOk: lastMenuOk });
    }
    if (request.method === "GET" && request.path === "/sync.js") {
      return {
        status: 200,
        headers: [{ name: "Content-Type", value: "application/javascript; charset=utf-8" }],
        body: utf8Bytes(SYNC_JS),
      };
    }
    if (request.method === "GET" && (request.path === "/sync" || request.path === "/sync/")) {
      return {
        status: 200,
        headers: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: utf8Bytes(SYNC_HTML),
      };
    }
    if (request.method === "POST" && request.path === "/sync/data") {
      const txt = utf8Text(request.body);
      const data = JSON.parse(txt);
      try {
        const store = readMenus();
        Object.keys(data.menus || {}).forEach((id) => { store.menus[id] = data.menus[id]; });
        writeMenus(store);
      } catch (e) {}
      try { host.emit("sync.data", { brands: Object.keys(data.menus || {}) }); } catch (e) {}
      if (target && data.menus) {
        Object.keys(data.menus).forEach((id) => {
          try {
            host.interconnect.sendQaicMessage(target, PKG, JSON.stringify({ type: "menu", brand: id, menu: data.menus[id] }));
          } catch (e) {
            try { host.emit("sync.error", { message: String(e && e.message || e) }); } catch (e2) {}
          }
        });
      }
      return json(200, { ok: true, pushed: target ? Object.keys(data.menus || {}).length : 0, target: !!target });
    }
    return json(404, { ok: false, error: "not found", path: request.path });
  } catch (e) {
    return json(500, { ok: false, error: String(e && e.stack || e) });
  }
}
