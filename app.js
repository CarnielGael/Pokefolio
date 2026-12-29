const $ = selector => document.querySelector(selector)
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`
const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"','&quot;')
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
const fmt = new Intl.NumberFormat('fr-FR', {style:'currency', currency:'EUR'})
const money = v => v > 0 ? fmt.format(v) : '—'
const date = (d, year=true) => new Date(d+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:year?'numeric':undefined})
const mirror = 'https://raw.githubusercontent.com/ZyzyThePizi/pokemon-price-data/main/'
const base = 'https://assets.tcgdex.net/'
const tcgdex = 'https://api.tcgdex.net/v2/'
const pageSize = 60
const starter = l => l === 'ja' ? 'SV2a' : 'sv03.5'
let lang = 'fr', selection = starter(lang), mine = false, listMode = false
let sets = [], cards = [], results = [], next = 0, owned = {}, market, sample, toastTimer
const key = c => lang + '/' + c.id
const qty = c => owned[key(c)] || 0
const quote = c => market.prices[c.pid] || []
const price = c => quote(c)[0] > 0 ? quote(c)[0] : null
const title = s => s.id === 'sv03.5' ? 'Pokémon 151' : s.name
const matchSet = s => !selection || s.id === selection
const gallery = $('#gallery'), detail = $('#detail')
function setTheme(theme) {
  document.documentElement.dataset.theme = theme
  const label = theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'
  $('#theme').title = label
  $('#theme').setAttribute('aria-label',label)
}
setTheme(document.documentElement.dataset.theme)
$('#theme').onclick = () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  setTheme(theme)
  try { localStorage.setItem('pokefolio.theme',theme) } catch {}
}

const storeKey = 'pokefolio.v1'
try { owned = JSON.parse(localStorage.getItem(storeKey)) || {} } catch {}
function notify(s) {
  $('#notice').textContent = s
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#notice').textContent = '', 3800)
}
async function json(url) {
  const res = await fetch(url, {signal: AbortSignal.timeout(18000)})
  if (!res.ok) throw Error('HTTP '+res.status)
  return res.json()
}

// One local index per language. Remote requests are only needed for updates, scans and details.
async function load(l) {
  $('#lang').disabled = true
  try {
    const data = await json('data/'+l+'.json')
    lang = l
    sets = data
    cards = sets.flatMap((set,order) => set.cards.map(([no,name,img,pid,reverse]) => ({
      id:set.id+'-'+no, no, name, img, pid, reverse, set, order, text:norm(name+' '+set.id+'-'+no)
    })))
    if (selection && !sets.some(matchSet)) selection = starter(l)
    $('#findSet').value = ''
    choose(mine ? '' : selection, mine)
  } finally { $('#lang').disabled = false; $('#lang').value = lang }
}

async function refresh() {
  $('#refresh').disabled = true
  try {
    const data = await json(mirror+'prices/latest.json')
    const stamp = data.sourceCreatedAt.slice(0,10)
    if (stamp < market.date || data.fields[2]!=='trend' || !data.rows.length) throw Error()
    const ids = new Set(Object.keys(market.prices).map(Number))
    for (const c of cards) if (c.pid) ids.add(c.pid)
    const prices = {}
    for (const [id,low,trend,,avg7,avg30,,foil] of data.rows)
      if (ids.has(id)) prices[id] = [trend,low,avg7,avg30,foil]
    if (Object.keys(prices).length < ids.size * .9) throw Error()
    market = {date:stamp,prices}
    histories.clear()
    const limit = next
    render()
    while (next<limit && next<results.length) appendCards()
    notify('Prix Cardmarket vérifiés le '+new Date().toLocaleDateString('fr-FR')+' · Guide du '+date(stamp))
    try { await (await caches.open(storeKey)).put('daily.json',new Response(JSON.stringify(market))) } catch {}
  } catch { notify('Mise à jour indisponible. Prix du '+date(market.date)+' conservés.') }
  finally { $('#refresh').disabled = false }
}

function sidebar() {
  const q = norm($('#findSet').value)
  $('#all small').textContent = sets.length
  $('#all').classList.toggle('active', !selection)
  const groups = new Map()
  for (const s of sets) {
    if (!norm(title(s)+' '+s.series+' '+s.id).includes(q)) continue
    if (!groups.has(s.series)) groups.set(s.series,[])
    groups.get(s.series).push(s)
  }
  $('#editions').innerHTML = [...groups].sort(([a],[b]) => (a==='Pokémon Pocket')-(b==='Pokémon Pocket'))
    .map(([series,items]) => `<details ${q || items.some(s=>s.id===(selection||starter(lang))) ? 'open':''}>
      <summary>${esc(series)}</summary>${items.reverse().map(s => {
        const local = lang==='fr' && /^sv(0[1-9]|10|0[3468]\.5)$/.test(s.id)
        const src = local ? 'assets/151/'+(s.id==='sv03.5'?'logo':s.id)+'.webp' : base+s.logo+'.webp'
        return `<button data-edition="${esc(s.id)}" class="${s.id===selection?'active':''}">
          ${s.logo?`<img loading="lazy" src="${esc(src)}" alt="">`:icon('stack')}
          <span>${esc(title(s))}</span><small>${s.cards.length}</small></button>`
      }).join('')}</details>`).join('') || '<p>Aucune édition trouvée.</p>'
}

function choose(id, collection=false) {
  selection = id
  mine = collection
  $('#query').value = $('#findSet').value = ''
  $('#filter').value = 'all'
  $('#filterBox').hidden = mine
  $('#catalog').setAttribute('aria-pressed',!mine)
  $('#mine').setAttribute('aria-pressed',mine)
  document.body.classList.remove('drawer')
  sidebar()
  render()
  window.scrollTo(0,0)
}

function banner() {
  const set = sets.find(s=>s.id===selection)
  const copies = cards.filter(qty)
  const scope = copies.filter(c=>matchSet(c.set))
  const total = set ? set.cards.length : cards.length
  const n = scope.reduce((a,c)=>a+qty(c),0)
  const value = scope.reduce((a,c)=>a+qty(c)*price(c),0)
  const known = scope.filter(price).length
  $('#count').textContent = copies.reduce((a,c)=>a+qty(c),0)
  $('#date').textContent = 'Guide du '+date(market.date)
  $('#series').textContent = mine ? (set ? title(set) : 'Mon album')+' · '+lang.toUpperCase() : set?.series || 'Catalogue · '+lang.toUpperCase()
  $('h1').textContent = mine ? 'Ma collection' : set ? title(set) : 'Toutes les éditions'
  $('h1').classList.toggle('long',$('h1').textContent.length>23)
  $('#meta').innerHTML = mine ?
    `${icon('book')}${n} exemplaire${n>1?'s':''} <i></i> ${known ? money(value) : '—'} estimés${known<scope.length?' · '+(scope.length-known)+' réf. sans prix':''}` :
    `${set?.date ? icon('calendar')+date(set.date):icon('stack')+sets.length+' éditions'}<i></i>${total.toLocaleString('fr-FR')} cartes`
  $('#progress').innerHTML = `<progress value="${scope.length}" max="${total}"></progress>${scope.length} / ${total.toLocaleString('fr-FR')} collectées`
}

function scan(c, large=false) {
  const local = !large && lang==='fr' && c.set.id==='sv03.5' && Number(c.no)<=15
  const remote = c.img.startsWith('https://')
  const src = local ? 'assets/151/'+c.no+'.webp' : remote ? c.img : base+c.img+(large?'/high.webp':'/low.webp')
  const backup = large && lang==='fr' && c.set.id==='sv03.5' && Number(c.no)<=15
  const alt = lang==='fr' && (c.img.startsWith('en/') || remote)
  return `<span class="scan">${c.img?`<img loading="${large?'eager':'lazy'}" src="${esc(src)}" ${backup?`data-fallback="assets/151/${c.no}.webp"`:''} alt="${esc(c.name)}" decoding="async">`:''}
    ${alt?'<b>EN</b>':''}</span>`
}
document.addEventListener('error', e=>{
  const img=e.target
  if (img.tagName!=='IMG') return
  if (img.dataset.fallback) {
    img.src=img.dataset.fallback
    delete img.dataset.fallback
  } else img.remove()
},true)

function render() {
  banner()
  const q = norm($('#query').value).replace(/^#/,'')
  const numberOnly = /^\d+$/.test(q)
  const filter = $('#filter').value, sort = $('#sortBy').value
  results = cards.filter(c=> matchSet(c.set) && (!mine || qty(c)) &&
    (filter==='all' || Boolean(qty(c))===(filter==='have')) &&
    (!q || (numberOnly ? Number(c.no)===Number(q) : c.text.includes(q))))
  if (sort==='name') results.sort((a,b)=>a.name.localeCompare(b.name,lang))
  if (sort==='high'||sort==='low') {
    const dir = sort==='high' ? -1 : 1
    results.sort((a,b)=>((price(a)??dir*Infinity)-(price(b)??dir*Infinity))*dir)
  }
  $('#info').textContent = q || filter!=='all' ? results.length+' résultat'+(results.length>1?'s':'') : ''
  gallery.replaceChildren()
  gallery.classList.toggle('multi',!selection)
  gallery.setAttribute('aria-busy','false')
  if (!results.length) gallery.innerHTML = `<div class="empty"><h2>${mine && !$('#count').textContent.match(/[1-9]/)?'Votre album est vide':'Aucune carte trouvée'}</h2>
    <button class="primary" data-reset>${q && selection?'Rechercher dans toutes les éditions':'Voir le catalogue'}</button></div>`
  next = 0
  appendCards()
}

function appendCards() {
  const end = Math.min(next+pageSize,results.length)
  let html = ''
  for (;next<end;next++) {
    const c = results[next], amount = qty(c)
    if (!selection && $('#sortBy').value==='number' && results[next-1]?.set!==c.set)
      html += `<h2 class="group">${esc(title(c.set))} <small>${esc(c.set.date.slice(0,4))}</small></h2>`
    html += `<article data-index="${next}">
      <button class="open" aria-label="Détails de ${esc(c.name)} ${esc(c.no)}">
        ${scan(c)}<span class="caption"><strong>${esc(c.name)}</strong>
        <small>${selection?'':esc(title(c.set))+' · '}#${esc(c.no)}</small></span>
        <b class="price">${money(price(c))}</b>
      </button>
      <button class="add ${amount?'owned':''}" title="Ajouter un exemplaire" aria-label="Ajouter ${esc(c.name)} à ma collection">${amount||icon('plus')}</button>
    </article>`
  }
  gallery.insertAdjacentHTML('beforeend',html)
  $('#more').hidden = next>=results.length
}

function change(c,delta) {
  const amount = Math.max(0,qty(c)+delta)
  if (amount) owned[key(c)]=amount
  else delete owned[key(c)]
  try { localStorage.setItem(storeKey,JSON.stringify(owned)) }
  catch { notify('Stockage indisponible. Modifications temporaires.') }
  if (detail.open) {
    $('#quantity').textContent=amount
    $('#subtract').disabled=!amount
  }
  if ($('#filter').value!=='all' || mine) {
    const limit = next
    render()
    while (next<limit && next<results.length) appendCards()
  } else {
    banner()
    const add = $(`[data-index="${results.indexOf(c)}"] .add`)
    if (add) { add.classList.toggle('owned',!!amount); add.innerHTML=amount||icon('plus') }
  }
}

gallery.onclick=e=>{
  if (e.target.closest('[data-reset]')) {
    const q = selection?$('#query').value:''
    choose(q?'':starter(lang))
    $('#query').value=q
    render()
    return
  }
  const row = e.target.closest('article')
  if (!row) return
  const card = results[row.dataset.index]
  if (e.target.closest('.add')) change(card,1)
  else openCard(card)
}
$('#editions').onclick=e=>{
  const btn = e.target.closest('[data-edition]')
  if (btn) choose(btn.dataset.edition,mine)
}
$('#all').onclick=()=>choose('',mine)
$('#catalog').onclick=()=>choose(selection||starter(lang))
$('#mine').onclick=()=>choose('',true)
$('#findSet').oninput=sidebar
const narrow = matchMedia('(max-width: 460px)')
function fitLabels() {
  const short = {all:'Toutes', high:'Prix ↓', low:'Prix ↑'}
  for (const option of document.querySelectorAll('#tools option'))
    option.label = (narrow.matches && short[option.value]) || option.text
}
narrow.onchange=fitLabels
fitLabels()
$('#query').oninput=$('#sortBy').onchange=$('#filter').onchange=render
$('#lang').onchange=e=>load(e.target.value).catch(()=>notify('Catalogue indisponible.'))
$('#more').onclick=appendCards
new IntersectionObserver(([entry])=>{
  if (entry.isIntersecting && !$('#more').hidden) appendCards()
},{rootMargin:'500px'}).observe($('#more'))
$('#refresh').onclick=refresh
$('#tiles').onclick=$('#rows').onclick=e=>{
  listMode=e.currentTarget.id==='rows'
  gallery.classList.toggle('list',listMode)
  $('#tiles').setAttribute('aria-pressed',!listMode)
  $('#rows').setAttribute('aria-pressed',listMode)
}
$('#source').onclick=()=>$('#about').showModal()
$('#showSets').onclick=()=>{ document.body.classList.add('drawer'); $('#hide').focus() }
$('#hide').onclick=$('#shade').onclick=()=>document.body.classList.remove('drawer')
document.addEventListener('keydown',e=>{if(e.key==='Escape') document.body.classList.remove('drawer')})
for (const el of document.querySelectorAll('dialog')) {
  el.querySelector('.close').onclick=()=>el.close()
  el.onclick=e=>{ if (e.target===el) el.close() }
}

// History rows are daily observations, not the 7-day or 30-day averages.
function plot(series,days) {
  const box = $('#chart')
  $('#ranges').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',+b.value===days))
  const last = Date.parse(series.at(-1)?.[0])
  const points = series.filter(([d,p])=>p>0 && last-Date.parse(d)<days*86400000)
  if (points.length<2) {
    box.textContent='Historique indisponible sur cette période.'
    return
  }
  const values=points.map(r=>r[1])
  const min=Math.min(...values),max=Math.max(...values),start=Date.parse(points[0][0])
  const coords=points.map(([d,p])=>[(Date.parse(d)-start)/(last-start)*400,max===min?52:96-86*(p-min)/(max-min)])
  const path='M'+coords.map(xy=>xy.join(',')).join(' L')
  const change=100*(values.at(-1)/values[0]-1)
  const pct=change.toLocaleString('fr-FR',{maximumFractionDigits:1,signDisplay:'exceptZero'})+' %'
  box.innerHTML=`<div class="readout"><span></span><b></b><small class="${change<0?'negative':'positive'}">${pct} sur la période</small></div>
    <div class="graph"><div class="scale"><span>${money(max)}</span><span>${min===max?'':money(min)}</span></div><div>
    <svg viewBox="0 0 400 108" preserveAspectRatio="none" aria-label="Tendance sur ${points.length} relevés" role="img">
      <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#8465fa" stop-opacity=".3"/><stop offset="100%" stop-color="#8465fa" stop-opacity=".02"/></linearGradient></defs>
      <path d="M0 10H400 M0 53H400 M0 96H400" stroke="#dedcea" stroke-dasharray="4"/>
      <path d="${path} L400 108 H0 Z" fill="url(#wash)"/>
      <path d="${path}" fill="none" stroke="#6747ed" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <circle r="4" fill="#6041dc" stroke="white" stroke-width="1.5"/>
    </svg>
    <div class="axis"><span>${date(points[0][0],false)}</span><span>${date(points.at(-1)[0],false)}</span></div></div></div>`
  const inspect=i=>{
    const [day,p]=points[i], [x,y]=coords[i]
    $('#chart circle').setAttribute('cx',x)
    $('#chart circle').setAttribute('cy',y)
    $('.readout span').textContent=date(day)
    $('.readout b').textContent=money(p)
  }
  const svg=$('#chart svg')
  svg.onpointermove=e=>{
    const bounds=svg.getBoundingClientRect(), x=400*(e.clientX-bounds.left)/bounds.width
    inspect(coords.reduce((best,p,i)=>Math.abs(p[0]-x)<Math.abs(coords[best][0]-x)?i:best,0))
  }
  svg.onpointerleave=()=>inspect(points.length-1)
  svg.onpointerleave()
}

const histories = new Map()
async function historyFor(id) {
  if (!id) return []
  if (!histories.has(id)) {
    const data = await json(mirror+'history/'+(id%1000)+'.json')
    histories.set(id,(data[id]||[]).filter(r=>r[2]>0).map(r=>[r[0],r[2]]))
  }
  return histories.get(id)
}

let active
function openCard(c) {
  active=c
  const url=tcgdex+lang+'/cards/'+encodeURIComponent(c.id)
  $('#cardInfo').innerHTML=`<div class="visual">${scan(c,true)}</div>
    <div class="facts">
      <small>${esc(title(c.set))} · #${esc(c.no)}${c.set.total?'/'+esc(c.set.total):''} · ${lang.toUpperCase()}</small>
      <h2>${esc(c.name)}</h2><p id="artist">${esc(c.set.series)}</p>
      <div class="amount"><div><small>Tendance Cardmarket</small><strong>${money(price(c))}</strong></div>
        <div class="step"><button id="subtract" aria-label="Retirer un exemplaire" ${qty(c)?'':'disabled'}>−</button>
        <b id="quantity">${qty(c)}</b><button id="addOne" aria-label="Ajouter un exemplaire">+</button></div>
      </div>
      <div class="stats"></div>
      <div class="history"><b>Historique</b><div id="ranges">${[7,30,90].map(n=>`<button value="${n}">${n} j</button>`).join('')}</div></div>
      <div id="chart">Chargement de l’historique…</div>
      <p class="note">Prix européens, toutes langues et tous états confondus pour cette référence. <a target="_blank" rel="noopener" href="${url}">Fiche TCGdex</a></p>
    </div>`
  $('#addOne').onclick=()=>change(c,1)
  $('#subtract').onclick=()=>change(c,-1)
  detail.showModal()
  detail.scrollTop=0
  const display=(p)=>{
    $('.amount strong').textContent=money(p[0])
    $('.stats').innerHTML=['Prix bas','Moy. 7 j','Moy. 30 j'].concat(c.reverse?['Reverse']:[])
      .map((label,i)=>`<div><small>${label}</small><b>${money(p[i+1])}</b></div>`).join('')
  }
  display(quote(c))
  const history=async id=>{
    let series=sample[id]||[], days=30
    const draw=()=>{
      if (active!==c) return
      plot(series,days)
      $('#ranges').onclick=e=>{ if(e.target.value) { days=+e.target.value; plot(series,days) } }
    }
    if (series.length) draw()
    try {
      const current=await historyFor(id)
      if (current.length>=series.length) series=current
    } catch {}
    draw()
  }
  if (c.pid) history(c.pid)
  json(url).then(data=>{
    if (active!==c) return
    $('#artist').textContent=[data.rarity,data.illustrator].filter(Boolean).join(' · ') || c.set.series
    const cm=data.pricing?.cardmarket
    if (!c.pid) {
      if (cm) display([cm.trend,cm.low,cm.avg7,cm.avg30,cm['trend-holo']])
      history(cm?.idProduct)
    }
  }).catch(()=>{ if (!c.pid && active===c) plot([],30) })
}

try {
  $('#refresh').disabled=true
  ;[market,sample] = await Promise.all([json('data/market.json'),json('data/sample.json')])
  try {
    const cached=await (await caches.open(storeKey)).match('daily.json')
    if (cached) {
      const saved=await cached.json()
      if (saved.date>=market.date) market=saved
    }
  } catch {}
  await load(lang)
  $('#refresh').disabled=false
  if (Date.now()-Date.parse(market.date)>36*3600000) refresh()
} catch {
  gallery.textContent='Ouvrez index.html avec Live Server et vérifiez que le dossier data est présent.'
}
