import { connectAstroboxWeb } from '@astrobox/plugin-v5/web'

const THEMES = {
  dark: {
    bg: '#0B0F14', bar: '#0E141B', chip: '#141D26', accent: '#4FF0D0', onAccent: '#06141A',
    text: '#EEF3F8', text2: '#C7D2E0', muted: '#6C7890', muted2: '#4E5A6D',
    pill: '#18202B', pillT: '#8A94A6', card: '#111922', card2: '#141C25',
    cellBg: '#141C25', cellT: '#5E6C82', cellOn: '#123B36', cellOnT: '#6FF6DC',
    cellSp: '#1B2233', cellSpT: '#8FA6FF', love: '#3A1D22', loveT: '#FF8A8A',
    delBg: '#2A1D22', delT: '#FF8A8A'
  },
  ivory: {
    bg: '#F7F2E6', bar: '#EFE7D6', chip: '#EADFCB', accent: '#0E9E86', onAccent: '#FFFFFF',
    text: '#2B251E', text2: '#4A4238', muted: '#7A6F5F', muted2: '#A29684',
    pill: '#E8DEC9', pillT: '#6E6353', card: '#FFFDF6', card2: '#EFE6D3',
    cellBg: '#EFE6D3', cellT: '#8C8170', cellOn: '#CDEDE3', cellOnT: '#0B7C69',
    cellSp: '#DDD9EF', cellSpT: '#5D57A8', love: '#FBE4E4', loveT: '#D64545',
    delBg: '#F3DEDC', delT: '#C0504D'
  }
}

const DEF_BRANDS = [
  { id: 'lk', name: '瑞幸咖啡', short: '瑞幸', digits: 3, total: 1000 },
  { id: 'hx', name: '喜茶', short: '喜茶', digits: 4, total: 10000 },
  { id: 'sb', name: '星巴克', short: '星巴克', digits: 0, total: 0, mode: 'phrase' }
]

const S = {
  theme: 'dark',          // 插件自己的背景
  watchTheme: 'dark',     // 手表的背景
  watchStyle: 'C',
  brand: 'lk', brands: DEF_BRANDS,
  recs: [], tab: 'book', page: 1, filter: 'all',
  devices: [], addr: '', connected: false,
  menusVer: {}, menuCache: {}, watchVc: 0, watchOld: false,
  menuVersions: {}, menuStore: {}, storageOk: true,
  adding: null
}

let web, reqSeq = 0, pending = {}

const $ = (id) => document.getElementById(id)
const view = $('view'), statusEl = $('status'), sheetRoot = $('sheetRoot'), tabsEl = $('tabs')

function setStatus(t) { statusEl.textContent = t || '' }

function applyTheme() {
  const t = THEMES[S.theme] || THEMES.dark
  const r = document.documentElement.style
  Object.keys(t).forEach((k) => r.setProperty('--' + k, t[k]))
}

function reqId() { return 'r' + (++reqSeq) }

function request(msg, timeoutMs) {
  return new Promise((resolve, reject) => {
    const rid = reqId()
    msg.reqId = rid
    const timer = setTimeout(() => { delete pending[rid]; reject(new Error('等待手表回复超时')) }, timeoutMs || 6000)
    pending[rid] = (m) => { clearTimeout(timer); resolve(m) }
    web.request('watch.send', { data: msg }).catch((e) => { clearTimeout(timer); delete pending[rid]; reject(e) })
  })
}

function onWatchMessage(msg) {
  if (!msg || !msg.type) return
  if (msg.reqId && pending[msg.reqId]) { const fn = pending[msg.reqId]; delete pending[msg.reqId]; fn(msg) }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

function effVer(id) { return Math.max((S.menusVer && S.menusVer[id]) || 0, (S.menuVersions && S.menuVersions[id]) || 0) }
function brandOf(id) { return (S.brands || DEF_BRANDS).find(b => b.id === id) || DEF_BRANDS[0] }
function padN(n, w) { let s = '' + n; while (s.length < w) s = '0' + s; return s }
function pad2(n) { return n < 10 ? '0' + n : '' + n }
function todayISO() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function shiftDate(iso, delta) {
  const p = iso.split('-'); const d = new Date(+p[0], +p[1] - 1, +p[2] + delta)
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}
const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
function dateLabel(iso) {
  const p = (iso || '').split('-'); if (p.length !== 3) return iso || ''
  const d = new Date(+p[0], +p[1] - 1, +p[2])
  return (+p[1]) + '.' + (+p[2]) + ' ' + WD[d.getDay()]
}

function recsOfBrand(bid) { return S.recs.filter(r => (r.brand || 'lk') === bid) }
function recOf(bid, cup) { return S.recs.filter(r => (r.brand || 'lk') === bid && r.cup === cup) }

function loveSet(digits) { return digits === 3 ? ['520', '521'] : ['0520', '0521'] }
function kindOf(n, digits) {
  if (loveSet(digits).indexOf(n) >= 0) return 'love'
  let same = true
  for (let i = 1; i < n.length; i++) if (n.charAt(i) !== n.charAt(0)) same = false
  return same ? 'sp' : ''
}

// ---------------- 渲染 ----------------
function render() {
  applyTheme()
  if (S.adding) { tabsEl.style.display = 'none'; renderAdd(); return }
  tabsEl.style.display = ''
  const isPhraseBrand = S.tab === 'book' && brandOf(S.brand).mode === 'phrase'
  const noScroll = (S.tab === 'book' && S.filter !== 'sp' && !isPhraseBrand)
  view.className = noScroll ? 'scroll noscroll' : 'scroll'
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab))
  if (S.tab === 'book') renderBook()
  else if (S.tab === 'records') renderRecords()
  else renderMe()
}

function escapeHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }

function openBrandSheet() {
  let h = '<div class="mask" data-act="maskclose"><div class="sheet" data-act="noop"><h3>选择品牌</h3>'
  S.brands.forEach((b) => {
    const mine = recsOfBrand(b.id)
    let sub = ''
    if (b.mode === 'phrase') {
      const s = {}; mine.forEach(r => { s[r.cup] = 1 })
      sub = Object.keys(s).length + ' 个口令'
    } else {
      const s = {}; mine.forEach(r => { s[r.cup] = 1 })
      sub = Object.keys(s).length + '/' + (b.total || 1000) + ' 已入册'
    }
    const cur = b.id === S.brand
    h += `<div class="brow" data-act="pickbrand" data-id="${b.id}"><div class="bcol"><div class="bname">${b.short || b.name}</div><div class="lbl">${sub}</div></div><div class="bcur">${cur ? '当前' : '›'}</div></div>`
  })
  h += '</div></div>'
  sheetRoot.innerHTML = h
}

function renderPhraseBook(b) {
  const mine = recsOfBrand(b.id)
  const seen = {}
  const rows = []
  for (let i = mine.length - 1; i >= 0; i--) {
    const r = mine[i]
    if (!r.cup || seen[r.cup]) continue
    seen[r.cup] = 1
    rows.push(r)
  }
  let h = ''
  h += `<div class="topbar"><button class="brandchip" data-act="brand"><span class="dot">●</span>${b.short} ›</button><span class="bcount"></span></div>`
  h += `<div class="titlerow"><div class="kicker">COFFEE BOOK</div><div class="h1">${b.short}号码本</div><div class="subtitle">不需要取餐号 · ${rows.length} 张已入册</div></div>`
  h += `<div class="pcard"><div class="pk">STARBUCKS PASSPHRASE JOURNAL</div><div class="pct">${b.short}口令册</div><div class="pdesc">啡快不发数字号，只发一句口令。记下你拿到的那一句，真实的才收进册子。</div><div class="psamples"><span>“今日锦鲤”</span><span>“文艺青年”</span><span>“都挺好”</span></div></div>`
  h += `<div class="sechead"><span>MY COFFEE PASSPORT</span><span>${mine.length} 杯真实记录</span></div>`
  if (!rows.length) {
    h += '<div class="pempty"><div class="pe1">第一页，留给下一杯。</div><div class="pe2">点下面的按钮，把啡快订单上的那一句口令记下来；没有口令也不会替你编一句。</div></div>'
  } else {
    h += '<div class="plist">'
    rows.forEach((r) => {
      h += `<div class="rec" data-act="cup" data-cup="${escapeAttr(r.cup)}" data-brand="${b.id}"><div class="rdrink" style="font-weight:700">${escapeHtml(r.cup)}</div><div class="rbrand">${escapeHtml(r.drink)} · ${dateLabel(r.date)}</div></div>`
    })
    h += '</div>'
  }
  h += '<div class="fabwrap"><button class="fab" data-act="openAdd">＋ 添加口令</button></div>'
  view.innerHTML = h
}

function renderBook() {
  const b = brandOf(S.brand)
  if (b.mode === 'phrase') { renderPhraseBook(b); return }
  const digits = b.digits || 3, total = b.total || 1000
  const mine = recsOfBrand(b.id)
  const set = {}
  mine.forEach(r => { set[r.cup] = r })
  const uniq = Object.keys(set).length
  const pages = Math.ceil(total / 100)
  const gpages = Math.ceil(total / 1000)
  if (S.page < 1) S.page = 1; if (S.page > pages) S.page = pages
  const base = (S.page - 1) * 100
  const gi = Math.floor((S.page - 1) / 10)
  let h = ''
  h += `<div class="topbar"><button class="brandchip" data-act="brand"><span class="dot">●</span>${b.short} ›</button><span class="bcount">${uniq}/${total} 已入册</span></div>`
  const kick = b.id === 'lk' ? 'LUCKIN BOOK' : (b.id === 'hx' ? 'HEYTEA BOOK' : 'NUMBER BOOK')
  h += `<div class="titlerow"><div class="kicker">${kick}</div><div class="h1">${b.short}号码本</div><div class="subtitle">${padN(0, digits)}-${padN(total - 1, digits)} · 共 ${mine.length} 条记录</div></div>`
  h += `<div class="filters"><button class="pill ${S.filter === 'all' ? 'on' : ''}" data-act="filter" data-v="all">全部</button><button class="pill ${S.filter === 'sp' ? 'on' : ''}" data-act="filter" data-v="sp">特殊</button></div>`

  if (S.filter === 'sp') {
    let sp = []
    for (let i = 0; i < 10; i++) { let x = ''; for (let j = 0; j < digits; j++) x += i; sp.push(x) }
    loveSet(digits).forEach(k => sp.push(k))
    sp.sort()
    h += '<div class="splist">'
    sp.forEach((n) => {
      const kind = kindOf(n, digits)
      const rows = recOf(b.id, n)
      const label = rows.length ? rows[0].drink : (kind === 'love' ? '爱情号' : '豹子号')
      const st = rows.length ? '' : (kind === 'love' ? 'background:var(--love);color:var(--loveT)' : 'background:var(--cellSp);color:var(--cellSpT)')
      h += `<div class="rec" style="margin:0 0 8px" data-act="cup" data-cup="${n}"><div class="chip" style="${st}">${n}</div><div class="rdrink">${label}</div></div>`
    })
    h += '</div>'
    h += '<div class="fabwrap"><button class="fab" data-act="openAdd">＋ 添加号码</button></div>'
    view.innerHTML = h
    return
  }

  if (gpages > 1) {
    const gs = gi * 1000
    h += `<div class="bar"><button class="arrow" data-act="gprev" ${gi <= 0 ? 'disabled' : ''}>‹</button><span class="glabel">${gi}XXX</span><span class="small">${padN(gs, digits)}-${padN(gs + 999, digits)}</span><button class="arrow" data-act="gnext" ${gi + 1 >= gpages ? 'disabled' : ''}>›</button></div>`
  }
  const pi = (S.page - 1) % 10 + 1
  h += `<div class="bar"><button class="arrow" data-act="pprev" ${S.page <= 1 ? 'disabled' : ''}>‹</button><span class="plabel">${padN(base, digits)}-${padN(base + 99, digits)}</span><span class="small">${pi}/10</span><button class="arrow" data-act="pnext" ${S.page >= pages ? 'disabled' : ''}>›</button></div>`

  h += '<div class="gridwrap"><div class="grid">'
  for (let i = 0; i < 100 && base + i < total; i++) {
    const n = padN(base + i, digits)
    const kind = kindOf(n, digits)
    let cls = 'cell' + (digits > 3 ? ' d4' : '')
    if (set[n]) cls += ' on'
    else if (kind === 'love') cls += ' love'
    else if (kind === 'sp') cls += ' sp'
    h += `<button class="${cls}" data-act="cup" data-cup="${n}">${n}</button>`
  }
  h += '</div></div>'
  h += '<div class="fabwrap"><button class="fab" data-act="openAdd">＋ 添加号码</button></div>'
  view.innerHTML = h
}

function renderRecords() {
  const list = S.recs.slice().sort((a, b) => {
    const da = a.date || '', db = b.date || ''
    if (da !== db) return da < db ? 1 : -1
    return 0
  })
  let h = `<div class="topbar"><div class="h1" style="font-size:22px">记录</div><span class="bcount">共 ${list.length} 条</span></div>`
  if (!list.length) { h += '<div class="lbl" style="padding:30px 14px">还没有记录</div>'; view.innerHTML = h; return }
  let last = ''
  list.forEach((r) => {
    if (r.date !== last) { h += `<div class="rec-day">${dateLabel(r.date)}</div>`; last = r.date }
    const b = brandOf(r.brand || 'lk')
    const cl = String(r.cup || '').length
    const cst = cl > 4 ? 'width:auto;padding:0 8px;font-size:13px' : ''
    h += `<div class="rec" data-act="cup" data-cup="${escapeAttr(r.cup)}" data-brand="${r.brand || 'lk'}"><div class="chip" style="${cst}">${escapeHtml(r.cup)}</div><div class="rdrink">${escapeHtml(r.drink)}</div><div class="rbrand">${b.short}</div></div>`
  })
  view.innerHTML = h
}

function optBtn(act, v, cur, label) {
  return `<button class="opt ${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`
}

function renderMe() {
  const devOpts = (S.devices || []).map(d => `<option value="${d.addr}" ${d.addr === S.addr ? 'selected' : ''}>${d.name || '设备'} · ${String(d.addr).slice(0, 8)}</option>`).join('')
  const verText = `手表 vc${S.watchVc || '?'}${S.watchOld ? '（旧包）' : ''} · 菜单 瑞幸 v${effVer('lk')} · 喜茶 v${effVer('hx')}${S.storageOk ? '' : ' · 本地存储不可用'}`
  let h = `<div class="topbar"><div class="h1" style="font-size:22px">我的</div></div>`

  h += `<div class="card"><div class="row"><select id="devSel" style="flex:1;min-width:120px">${devOpts || '<option value="">（没有已连接设备）</option>'}</select><button class="btn" data-act="connect">${S.connected ? '重新拉起手表' : '打开手表应用并连接'}</button></div></div>`

  h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="small">${verText}</span></div><div class="row" style="margin-top:10px"><button class="btn" data-act="upd" ${S.connected ? '' : 'disabled'}>检查更新</button><span class="small">GitHub · drink-numberbook-data</span></div></div>`

  h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="small">记录文件（${(S.recs || []).length} 条）</span><span class="row"><button class="btn ghost" data-act="doExport">导出</button><button class="btn ghost" data-act="doImport">导入</button></span></div></div>`

  h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="small">关于</span><span class="small">作者 @llllfish</span></div><div class="row" style="margin-top:10px"><button class="btn ghost" data-act="openRepo">开源仓库 GitHub</button><button class="btn ghost" data-act="openData">菜单数据仓库</button></div></div>`

  h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="small">手表背景</span><span class="row">${optBtn('wtheme', 'dark', S.watchTheme, '深色')}${optBtn('wtheme', 'ivory', S.watchTheme, '象牙白')}</span></div>`
  h += `<div class="row" style="justify-content:space-between;margin-top:10px"><span class="small">插件背景</span><span class="row">${optBtn('ptheme', 'dark', S.theme, '深色')}${optBtn('ptheme', 'ivory', S.theme, '象牙白')}</span></div></div>`
  view.innerHTML = h
}

// ---------------- 添加记录（仿手表） ----------------
function currentAddMenu() {
  return S.menuCache[S.adding.brand] || null
}

function renderAddPhrase(a, b) {
  const today = todayISO()
  const menu = currentAddMenu()
  const mine = recsOfBrand(b.id)
  const seen = {}
  const recent = []
  for (let i = mine.length - 1; i >= 0 && recent.length < 8; i--) {
    const c = mine[i].cup
    if (!c || seen[c]) continue
    seen[c] = 1
    recent.push(c)
  }
  let h = '<div class="addview">'
  h += `<div class="atop"><button class="abtn" data-act="addback">‹ 返回</button><div class="atitle">添加口令</div><span class="lbl">${dateLabel(a.date)}</span></div>`
  h += '<div class="abody"><div class="aleft">'
  h += '<div class="lbl" style="margin-bottom:6px">口令（照订单页原话写）</div>'
  h += `<input id="phraseIn" class="pin" type="text" maxlength="16" placeholder="例：今日锦鲤" value="${escapeAttr(a.phrase || '')}">`
  if (recent.length) h += '<div class="lbl" style="margin:12px 0 4px">记过的口令</div><div class="prchips">' + recent.map(c => `<button class="prchip" data-act="pickphrase" data-v="${escapeAttr(c)}">${escapeHtml(c)}</button>`).join('') + '</div>'
  h += '<div class="lbl" style="margin:12px 0 4px">饮品</div>'
  if (!menu) h += '<div class="lbl">正在读取菜单…</div>'
  else {
    const cats = [{ name: '常用', items: menu.shortcuts || [] }].concat(menu.categories || [])
    a._cats = cats
    if (a.catIdx == null || a.catIdx >= cats.length) a.catIdx = 0
    h += '<div class="cats">' + cats.map((c, i) => `<button class="cat ${i === a.catIdx ? 'on' : ''}" data-act="addcat" data-v="${i}">${c.name}</button>`).join('') + '</div>'
    h += '<div class="drinks">' + (cats[a.catIdx].items || []).map(nm => `<button class="drink ${nm === a.drink ? 'on' : ''}" data-act="adddrink" data-v="${escapeAttr(nm)}">${nm}</button>`).join('') + '</div>'
  }
  h += '</div><div class="aright">'
  h += `<div class="lbl" style="margin-bottom:6px">口令</div><div class="pword">${a.phrase ? escapeHtml(a.phrase) : '—'}</div>`
  h += `<div class="daterow" style="margin-top:14px"><button class="dbtn" data-act="adddminus">−</button><span class="lbl">${dateLabel(a.date)}</span><button class="dbtn" data-act="adddplus" ${a.date >= today ? 'disabled' : ''}>+</button></div>`
  const ok = String(a.phrase || '').trim().length > 0 && !!a.drink
  h += `<button class="savebtn ${ok ? 'on' : ''}" data-act="addsave">保存</button>`
  h += '</div></div></div>'
  view.innerHTML = h
}

function renderAdd() {
  const a = S.adding
  const b = brandOf(a.brand)
  if (b.mode === 'phrase') { renderAddPhrase(a, b); return }
  const digits = b.digits || 3
  const today = todayISO()
  const menu = currentAddMenu()
  let h = '<div class="addview">'
  h += `<div class="atop"><button class="abtn" data-act="addback">‹ 返回</button><div class="atitle">添加记录</div><span class="lbl">${dateLabel(a.date)}</span></div>`
  h += '<div class="abody"><div class="aleft">'
  h += '<div class="bchips">' + S.brands.map(x => `<button class="bchip ${x.id === a.brand ? 'on' : ''}" data-act="addbrand" data-v="${x.id}">${x.short || x.name}</button>`).join('') + '</div>'
  if (!menu) {
    h += '<div class="lbl">正在读取手表菜单…</div>'
  } else {
    const cats = [{ name: '常用', items: menu.shortcuts || [] }].concat(menu.categories || [])
    a._cats = cats
    if (a.catIdx == null || a.catIdx >= cats.length) a.catIdx = 0
    h += '<div class="cats">' + cats.map((c, i) => `<button class="cat ${i === a.catIdx ? 'on' : ''}" data-act="addcat" data-v="${i}">${c.name}</button>`).join('') + '</div>'
    h += '<div class="drinks">' + (cats[a.catIdx].items || []).map(nm => `<button class="drink ${nm === a.drink ? 'on' : ''}" data-act="adddrink" data-v="${escapeAttr(nm)}">${nm}</button>`).join('') + '</div>'
  }
  h += '</div><div class="aright">'
  h += `<div class="lbl" style="margin-bottom:4px">杯号（${digits} 位）</div><div class="boxes">`
  for (let i = 0; i < digits; i++) {
    const ch = a.digits.length > i ? a.digits.charAt(i) : '·'
    h += `<div class="dbox ${a.digits.length > i ? 'on' : ''}">${ch}</div>`
  }
  h += '</div><div class="pad">'
  ;['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'clr'].forEach((k) => {
    h += `<button class="key" data-act="addkey" data-v="${k}">${k === 'del' ? '←' : (k === 'clr' ? '清' : k)}</button>`
  })
  h += '</div>'
  h += `<div class="daterow"><button class="dbtn" data-act="adddminus">−</button><span class="lbl">${dateLabel(a.date)}</span><button class="dbtn" data-act="adddplus" ${a.date >= today ? 'disabled' : ''}>+</button></div>`
  const ok = a.digits.length === digits && !!a.drink
  h += `<button class="savebtn ${ok ? 'on' : ''}" data-act="addsave">保存</button>`
  h += '</div></div></div>'
  view.innerHTML = h
}

async function openAdd(brand, cup) {
  const b = brandOf(brand)
  if (b.mode === 'phrase') {
    S.adding = { brand: b.id, mode: 'phrase', phrase: (cup || ''), catIdx: 0, drink: '', date: todayISO() }
  } else {
    S.adding = { brand: b.id, mode: 'digits', catIdx: 0, drink: '', digits: (cup || '').slice(0, b.digits || 3), phrase: '', date: todayISO() }
  }
  render()
  await ensureMenu(b.id)
  render()
}

async function ensureMenu(brandId) {
  if (S.menuCache[brandId]) return
  const st = (S.menuStore || {})[brandId]
  if (st && st.categories && st.categories.length) { S.menuCache[brandId] = st; return }
  if (!S.connected) { S.menuCache[brandId] = { shortcuts: [], categories: [] }; return }
  try {
    const m = await request({ type: 'getMenu', brand: brandId }, 6000)
    if (m && m.type === 'menuData' && m.menu) S.menuCache[brandId] = m.menu
  } catch (e) { setStatus('读取菜单失败：' + e.message) }
  if (!S.menuCache[brandId]) S.menuCache[brandId] = { shortcuts: [], categories: [] }
}

// ---------------- 底部 sheet ----------------
function closeSheet() { sheetRoot.innerHTML = '' }

function openSheet(cup, brand) {
  const bid = brand || S.brand
  const b = brandOf(bid)
  const rows = recOf(bid, cup)
  let h = `<div class="mask" data-act="maskclose"><div class="sheet" data-act="noop"><h3>${cup} · ${b.short}${rows.length ? '' : ' · 未收集'}</h3>`
  rows.forEach((r) => {
    h += `<div class="srow"><input type="text" data-rid="${r.id}" value="${escapeAttr(r.drink)}" placeholder="饮品名"><button class="btn ghost" data-act="rename-one" data-id="${r.id}" data-cup="${cup}" data-brand="${bid}">保存</button></div>`
  })
  h += `<div class="row" style="margin-top:10px"><button class="btn" data-act="addforcup" data-cup="${cup}" data-brand="${bid}">＋ 再加一杯</button>`
  if (rows.length) h += `<button class="btn danger" data-act="del-cup" data-cup="${cup}" data-brand="${bid}">删除该号码（${rows.length} 条）</button>`
  h += `<button class="btn ghost" data-act="closeSheet">关闭</button></div></div></div>`
  sheetRoot.innerHTML = h
}
function escapeAttr(s) { return String(s || '').replace(/"/g, '&quot;').replace(/</g, '&lt;') }

// ---------------- 数据操作 ----------------
function applyStatus(st) {
  if (!st) return false
  let dirty = false
  if (st.watchTheme !== undefined) { /* n/a */ }
  if (st.theme && st.theme !== S.watchTheme) { S.watchTheme = st.theme; dirty = true }
  if (st.style) S.watchStyle = st.style
  if (st.vc) S.watchVc = st.vc
  if (st.menus) {
    S.watchOld = false
    if (JSON.stringify(st.menus) !== JSON.stringify(S.menusVer)) { S.menusVer = st.menus; dirty = true }
  } else {
    S.watchOld = true
  }
  if (st.brands) {
    const merged = st.brands.slice()
    DEF_BRANDS.forEach((d) => { if (!merged.some(x => x.id === d.id)) merged.push(d) })
    if (JSON.stringify(merged) !== JSON.stringify(S.brands)) { S.brands = merged; dirty = true }
  }
  return dirty
}

async function loadAll() {
  try {
    const st = await request({ type: 'status' }, 5000)
    applyStatus(st)
    const m = await request({ type: 'records' }, 8000)
    S.recs = (m && m.records) || []
    S.menuCache = {}
    try { const ms = await web.request('menus.get'); S.menuVersions = (ms && ms.versions) || {}; S.menuStore = (ms && ms.menus) || {} } catch (e2) {}
    render()
    setStatus('')
  } catch (e) {
    setStatus('读取失败：' + e.message)
  }
}

async function refreshStatus() {
  if (!S.connected) return
  if (document.hidden) return
  if (sheetRoot.innerHTML) return
  if (S.adding) return
  try {
    try { const ms = await web.request('menus.get'); const nx = (ms && ms.versions) || {}; if (JSON.stringify(nx) !== JSON.stringify(S.menuVersions)) { S.menuVersions = nx; S.menuStore = (ms && ms.menus) || S.menuStore; render() } } catch (e1) {}
    const st = await request({ type: 'status' }, 2500)
    if (!st || !st.type) return
    const themeChanged = !!(st.theme && st.theme !== S.watchTheme)
    let dirty = applyStatus(st)
    if (st && typeof st.records === 'number' && st.records !== (S.recs || []).length) {
      try { const m = await request({ type: 'records' }, 6000); S.recs = (m && m.records) || []; S.menuCache = {}; dirty = true } catch (e2) {}
    }
    if (dirty) {
      // 只是手表主题变了：只切色板，不重建 DOM
      if (themeChanged && S.tab === 'book' && !S.adding && JSON.stringify(S.menusVer) === JSON.stringify(st.menus || S.menusVer)) applyTheme()
      else render()
    }
  } catch (e) { /* 忽略单次超时 */ }
}

async function connectWatch() {
  const sel = $('devSel')
  const a = (sel && sel.value) || S.addr
  if (!a) { setStatus('没有可用设备'); return }
  try {
    setStatus('登记设备与快应用通道…')
    await web.request('devices.use', { addr: a })
    S.addr = a
    try { await web.request('qa.open', { addr: a, page: 'connect' }) } catch (e) { setStatus('打开手表应用失败：' + e.message) }
    for (let i = 0; i < 15; i++) {
      await sleep(1000)
      setStatus('等待手表响应（' + (i + 1) + '/15）…')
      try {
        const m = await request({ type: 'ping' }, 1500)
        if (m && m.type === 'pong') {
          S.connected = true
          setStatus('已连接手表')
          await loadAll()
          return
        }
      } catch (e) {}
    }
    S.connected = false
    setStatus('连接超时：请确认手表停在「连接同步」页，再点一次「打开手表应用并连接」')
    render()
  } catch (e) {
    setStatus('连接失败：' + e.message)
  }
}

// ---------------- 事件 ----------------
view.addEventListener('input', (ev) => {
  if (ev.target && ev.target.id === 'phraseIn' && S.adding) {
    S.adding.phrase = ev.target.value
    const btn = view.querySelector('.savebtn')
    if (btn) btn.classList.toggle('on', String(S.adding.phrase).trim().length > 0 && !!S.adding.drink)
  }
})

view.addEventListener('click', async (ev) => {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null
  if (!el) return
  const act = el.dataset.act

  // 添加页
  if (act === 'addback') { S.adding = null; render(); return }
  if (S.adding) {
    const a = S.adding
    if (act === 'addbrand') {
      if (a.brand === el.dataset.v) return
      const b = brandOf(el.dataset.v)
      if (b.mode === 'phrase') S.adding = { brand: b.id, mode: 'phrase', phrase: a.phrase || '', catIdx: 0, drink: '', date: a.date }
      else S.adding = { brand: b.id, mode: 'digits', catIdx: 0, drink: '', digits: String(a.digits || '').slice(0, b.digits || 3), phrase: '', date: a.date }
      render(); await ensureMenu(b.id); render(); return
    }
    if (act === 'pickphrase') { a.phrase = el.dataset.v || ''; render(); return }
    if (act === 'addcat') { a.catIdx = +el.dataset.v; render(); return }
    if (act === 'adddrink') { a.drink = el.dataset.v; render(); return }
    if (act === 'addkey') {
      const k = el.dataset.v
      const max = (brandOf(a.brand).digits || 3)
      if (k === 'del') a.digits = a.digits.slice(0, -1)
      else if (k === 'clr') a.digits = ''
      else if (a.digits.length < max) a.digits += k
      render(); return
    }
    if (act === 'adddminus') { a.date = shiftDate(a.date, -1); render(); return }
    if (act === 'adddplus') { if (a.date < todayISO()) a.date = shiftDate(a.date, 1); render(); return }
    if (act === 'addsave') {
      let cupVal = ''
      if (brandOf(a.brand).mode === 'phrase') {
        cupVal = String(a.phrase || '').trim()
        if (!cupVal || !a.drink) { setStatus('请填写口令并选择饮品'); return }
      } else {
        const max = (brandOf(a.brand).digits || 3)
        if (a.digits.length !== max || !a.drink) { setStatus('请填满杯号并选择饮品'); return }
        cupVal = a.digits
      }
      try {
        const m = await request({ type: 'add', cup: cupVal, brand: a.brand, drink: a.drink, date: a.date }, 8000)
        if (m && m.ok === false) { setStatus('添加失败：' + (m.error || '')); return }
        setStatus('已添加 ' + cupVal + ' ' + a.drink)
        if (m && m.item) S.recs.push(m.item)
        S.adding = null; S.brand = a.brand
        S.menuCache = {}
        render()
      } catch (e) { setStatus('添加失败：' + e.message) }
      return
    }
    return
  }

  if (act === 'cup') { openSheet(el.dataset.cup, el.dataset.brand || S.brand); return }
  if (act === 'filter') { S.filter = el.dataset.v; S.page = 1; render(); return }
  if (act === 'openAdd') { openAdd(S.brand, ''); return }
  if (act === 'brand') { openBrandSheet(); return }
  if (act === 'pprev') { S.page = Math.max(1, S.page - 1); render(); return }
  if (act === 'pnext') { const pages = Math.ceil(brandOf(S.brand).total / 100); S.page = Math.min(pages, S.page + 1); render(); return }
  if (act === 'gprev') { S.page = Math.max(1, (Math.floor((S.page - 1) / 10) - 1) * 10 + 1); render(); return }
  if (act === 'gnext') { S.page = (Math.floor((S.page - 1) / 10) + 1) * 10 + 1; render(); return }
  if (act === 'connect') { connectWatch(); return }
  if (act === 'upd') {
    setStatus('读取手表菜单版本…')
    try { const st = await request({ type: 'status' }, 4000); applyStatus(st) } catch (e) {}
    try { const ms = await web.request('menus.get'); S.menuVersions = (ms && ms.versions) || {}; S.menuStore = (ms && ms.menus) || {} } catch (e) {}
    render()
    const v = S.brands.map(b => b.id + ':' + effVer(b.id)).join(',')
    setStatus('')
    try { await web.request('sync.open', { versions: v }); } catch (e) { setStatus('失败：' + e.message) }
    return
  }
  if (act === 'openRepo') {
    try { await web.request('open.url', { url: 'https://github.com/llllfish/drink-numberbook' }) } catch (e) { setStatus('打开失败：' + e.message) }
    return
  }
  if (act === 'openData') {
    try { await web.request('open.url', { url: 'https://github.com/llllfish/drink-numberbook-data' }) } catch (e) { setStatus('打开失败：' + e.message) }
    return
  }
  if (act === 'doExport') {
    try {
      setStatus('已打开系统保存窗口…')
      const recs = (S.recs || []).map(r => ({ cup: r.cup, brand: r.brand || 'lk', drink: r.drink, date: r.date }))
      const res = await web.request('export.native', { records: recs })
      if (res && res.ok) setStatus('已导出 ' + res.count + ' 条 → ' + res.name)
      else setStatus('已取消导出')
    } catch (e) { setStatus('导出失败：' + e.message) }
    return
  }
  if (act === 'doImport') {
    if (!S.connected) { setStatus('请先连接手表'); return }
    try {
      setStatus('已打开系统文件选择器…')
      const res = await web.request('import.native')
      if (!res || res.canceled) { setStatus('已取消导入'); return }
      if (!res.ok) { setStatus('导入失败：' + (res.error || '')); return }
      setStatus('已发给手表 ' + res.total + ' 条，等待确认…')
      let done = false
      for (let i = 0; i < 30 && !done; i++) {
        await sleep(700)
        try {
          const st = await web.request('import.state')
          setStatus('导入中：手表已确认 ' + st.acked + '/' + st.total)
          if (st.acked >= st.total) done = true
        } catch (e) {}
      }
      setStatus(done ? '导入完成（' + res.total + ' 条，来自 ' + res.name + '）' : '部分记录没有回执，请确认手表快应用仍开着')
      await loadAll()
    } catch (e) { setStatus('导入失败：' + e.message) }
    return
  }
  if (act === 'wtheme') {
    const v = el.dataset.v
    S.watchTheme = v; render()
    let ok = false
    for (let k = 0; k < 2 && !ok; k++) {
      try { const m = await request({ type: 'setTheme', theme: v }, 4000); if (m && m.type === 'themeOk') ok = true } catch (e) {}
    }
    setStatus(ok ? '手表背景已切换' : '手表未回应（请保持手表连接页打开）')
    return
  }
  if (act === 'ptheme') {
    S.theme = el.dataset.v
    render()
    try { await web.request('settings.set', { theme: S.theme }) } catch (e) { setStatus('保存失败：' + e.message) }
    return
  }
})

sheetRoot.addEventListener('click', async (ev) => {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null
  if (!el) return
  const act = el.dataset.act
  if (act === 'maskclose' || act === 'closeSheet') { closeSheet(); return }
  if (act === 'pickbrand') {
    const id = el.dataset.id
    closeSheet()
    if (id && id !== S.brand) { S.brand = id; S.page = 1; S.filter = 'all'; render() }
    return
  }
  if (act === 'noop') return
  if (act === 'addforcup') { const c = el.dataset.cup, b = el.dataset.brand; closeSheet(); openAdd(b, c); return }
  if (act === 'rename-one') {
    const inp = el.parentElement.querySelector('input')
    const v = (inp.value || '').trim()
    if (!v) return
    try {
      await request({ type: 'rename', items: [{ id: el.dataset.id, drink: v }] }, 8000)
      await loadAll(); openSheet(el.dataset.cup, el.dataset.brand)
    } catch (e) { setStatus('失败：' + e.message) }
    return
  }
  if (act === 'del-cup') {
    try {
      await request({ type: 'delete', cup: el.dataset.cup, brand: el.dataset.brand }, 8000)
      closeSheet(); await loadAll()
    } catch (e) { setStatus('失败：' + e.message) }
  }
})

document.querySelectorAll('.tab').forEach((b) => {
  b.addEventListener('click', () => {
    S.tab = b.dataset.tab; setStatus(''); render()
    if (S.connected) {
      request({ type: 'records' }, 6000).then((m) => { const nx = (m && m.records) || []; if (JSON.stringify(nx) !== JSON.stringify(S.recs)) { S.recs = nx; S.menuCache = {}; render() } }).catch(() => {})
    }
    refreshStatus()
  })
})

async function refreshDevices() {
  const list = await web.request('devices.list')
  S.devices = list || []
  if (!S.addr && S.devices.length) S.addr = S.devices[0].addr
}

async function start() {
  web = connectAstroboxWeb()
  web.on('watch.message', onWatchMessage)
  web.on('devices.changed', () => { S.connected = false; refreshDevices().then(render).catch(() => {}) })
  web.on('sync.data', (d) => setStatus('已推送给手表' + (d && d.brands ? '：' + d.brands.join(', ') : '')))
  web.on('sync.error', (d) => setStatus('推送出错：' + (d && d.message || '')))
  web.on('watch.raw', (d) => setStatus('收到无法识别的数据：' + (d && d.text || '')))
  window.addEventListener('pagehide', () => { web.close() }, { once: true })
  applyTheme()
  render()
  await web.ready
  try { const dg = await web.request('diag'); S.storageOk = !!(dg && dg.storageOk) } catch (e) {}
  try {
    const st = await web.request('settings.get')
    if (st && (st.theme === 'dark' || st.theme === 'ivory')) { S.theme = st.theme; applyTheme(); render() }
  } catch (e) {}
  await refreshDevices()
  render()
  setStatus('')
  try { const ms = await web.request('menus.get'); S.menuVersions = (ms && ms.versions) || {}; S.menuStore = (ms && ms.menus) || {}; render() } catch (e) {}
}

setInterval(() => { if (S.connected && !document.hidden) refreshStatus() }, 6000)

start().catch((e) => setStatus('连接失败：' + e.message))
