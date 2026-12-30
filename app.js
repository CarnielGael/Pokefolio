import {unseal} from './vault.js'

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
const lots = c => owned[key(c)] || []
const qty = c => owned[key(c)]?.reduce((n,row)=>n+row.count,0) || 0
const quote = c => market.prices[c.pid] || []
const price = c => quote(c)[0] > 0 ? quote(c)[0] : null
const digital = c => c.set.series === 'Pokémon Pocket'
const ctGrades = {M:'Mint', NM:'Near Mint', SP:'Slightly Played', MP:'Moderately Played', PL:'Played', HP:'Heavily Played', PO:'Poor'}
const oldGrades = {EX:'Excellent',GD:'Good',LP:'Light Played'}
const grades = {U:'À préciser', ...ctGrades, ...oldGrades}
const options = labels => Object.entries(labels).map(([id,name])=>
  `<option value="${id}">${id==='U'?name:id+' · '+name}</option>`).join('')
const gradeOptions = options({U:grades.U,...ctGrades})+'<optgroup label="Cardmarket uniquement">'+options(oldGrades)+'</optgroup>'
const catalogueFilters = $('#filter').innerHTML
const collectionFilters = '<option value="all">Tous les états</option>'+gradeOptions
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
const albumKey = 'pokefolio.v2'
const newLot = (count=1) => ({count,grade:'U',reverse:false,cents:null})
// Import V1 quantities without guessing condition or modifying the V1 backup.
function readAlbum() {
  const saved = localStorage.getItem(albumKey)
  if (saved) {
    const data=JSON.parse(saved)
    for (const rows of Object.values(data)) {
      if (!Array.isArray(rows) || rows.some(r=>!Object.hasOwn(grades,r.grade) ||
        !Number.isSafeInteger(r.count) || r.count<1 ||
        (r.cents!==null && (!Number.isSafeInteger(r.cents) || r.cents<0)))) throw Error()
    }
    return data
  }
  const counts = JSON.parse(localStorage.getItem(storeKey) || '{}')
  return Object.fromEntries(Object.entries(counts).filter(([,n])=>n>0).map(([id,n])=>[id,[newLot(n)]]))
}
let readable = true
try { owned = readAlbum() } catch { readable = false }

// The only private data fetched by the browser is an encrypted snapshot.
let snapshot = null, passphrase = ''
const chosenGrade = () => $('#ctGrade').value
const isReverse = () => $('#ctFinish').value==='R'
const matchPrice = (c,grade,reverse) => !digital(c) && (!reverse || c.reverse) &&
  snapshot?.prices[[c.pid,lang,reverse?'R':'S',grade].join('/')] || null
const privateCatalogue = () => snapshot && chosenGrade()!=='U'
function cataloguePrice(c) {
  if (!privateCatalogue()) return price(c)
  const unit=matchPrice(c,chosenGrade(),isReverse())?.[0]
  return unit ? unit/100 : null
}
function showPrices() {
  $('#pricing').hidden=!snapshot
  $('#priceChoices').hidden=mine
  $('#access span').textContent=snapshot?'Verrouiller':'Prix par état'
  const general=!mine && !privateCatalogue()
  $('#pricing b').textContent=general?'Cardmarket':'CardTrader'
  $('#ctDate').textContent=snapshot ? (general ? 'Guide général · '+date(market.date) :
    lang.toUpperCase()+' · '+date(snapshot.asOf.slice(0,10))+(mine?' · Médianes par état':' · Médianes')) : ''
  $('#ctFinish').disabled=!privateCatalogue()
}
$('#ctGrade').innerHTML='<option value="U">Guide Cardmarket</option>'+options(ctGrades)
$('#ctGrade').value='NM'
$('#ctGrade').onchange=$('#ctFinish').onchange=()=>rerender()

async function fetchSnapshot(secret) {
  if (!crypto.subtle) throw Error('Ouvrez le site en HTTPS ou sur localhost.')
  const r=await fetch('data/cardtrader.bin',{cache:'no-store',signal:AbortSignal.timeout(60000)})
  if (!r.ok) throw Error('Relevé absent. Lancez Pokéfolio dans GitHub Actions.')
  const bytes=await r.arrayBuffer()
  try {
    const data=await unseal(bytes,secret)
    if (!data.prices || !Object.keys(data.prices).length || !Number.isFinite(Date.parse(data.asOf))) throw Error()
    return data
  } catch { throw Error('Mot de passe incorrect ou fichier illisible.') }
}

const unlock=$('#unlock')
let attempt=0
$('#access').onclick=()=>{
  if (!snapshot) return unlock.showModal()
  passphrase=''
  snapshot=null
  $('#offers').replaceChildren()
  $('#lots').replaceChildren()
  for (const id of ['subtotal','breakdown','observed']) $('#'+id).textContent=''
  rerender()
}
unlock.onclose=()=>{
  attempt++
  $('#pass').value=$('#fail').textContent=''
  $('#enter').disabled=false
}
$('#unlockForm').onsubmit=async e=>{
  e.preventDefault()
  const id=++attempt, secret=$('#pass').value
  $('#enter').disabled=true
  $('#fail').textContent='Ouverture du relevé…'
  try {
    const data=await fetchSnapshot(secret)
    if (id!==attempt || !unlock.open) return
    snapshot=data
    passphrase=secret
    unlock.close()
    rerender()
  } catch (error) {
    if (id!==attempt) return
    $('#fail').textContent=error instanceof TypeError || error.name==='TimeoutError' ? 'Connexion impossible. Réessayez plus tard.' : error.message
    $('#pass').focus()
    $('#pass').select()
    $('#enter').disabled=false
  }
}

function showOffers(c) {
  $('#trader').hidden=!snapshot || digital(c)
  if ($('#trader').hidden) return
  const finish=$('#detailFinish')
  finish.parentElement.hidden=!c.reverse
  const rows=[]
  for (const [grade,name] of Object.entries(ctGrades)) {
    const offer=matchPrice(c,grade,finish.value==='R')
    if (!offer) continue
    const [median,low,n]=offer
    rows.push(`<tr class="${chosenGrade()===grade?'highlight':''}"><td title="${name}">${grade}<span class="longName"> · ${name}</span></td>
      <td>${n}</td><td>${euros(low)}</td><td>${euros(median)}</td></tr>`)
  }
  $('#ctHeading').textContent='CardTrader · '+lang.toUpperCase()
  $('#offers').innerHTML=rows.length ? `<table><thead><tr><th>État</th><th>Vendeurs</th><th>Minimum</th><th>Médiane</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>` : '<p>Aucune offre correspondante dans ce relevé.</p>'
  $('#observed').textContent='Relevé du '+date(snapshot.asOf.slice(0,10))+' · Prix demandés, hors port'
}
$('#detailFinish').onchange=()=>showOffers(active)

// Manual amounts always win. Never substitute a different language, grade or finish.
const euros = n => fmt.format(n/100)
function autoPrice(c,row) {
  if (digital(c)) return {}
  if (snapshot && row.grade!=='U') {
    const offer=matchPrice(c,row.grade,row.reverse)
    return {source:'trader', unit:offer?.[0], sellers:offer?.[2]}
  }
  const value=quote(c)[row.reverse?4:0]
  return {source:'guide', unit:value>0 ? Math.round(value*100) : null}
}
const emptyValue = () => ({count:0,entered:0,trader:0,guide:0,missing:0,manual:0})
function valuation(c,rows,v=emptyValue()) {
  for (const row of rows) {
    v.count+=row.count
    if (row.cents!=null) v.manual+=row.count
    const {unit,source}=row.cents!=null ? {unit:row.cents,source:'entered'} : autoPrice(c,row)
    if (unit==null) v.missing+=row.count
    else v[source]+=unit*row.count
  }
  return v
}
const totalPrice = v => v.count>v.missing ? v.entered+v.trader+v.guide : null
const amountLabel = v => totalPrice(v)==null ? '—' : (v.trader||v.guide?'≈ ':'')+euros(totalPrice(v))
function breakdown(v) {
  return [v.manual && 'Prix saisis '+euros(v.entered), v.trader && 'CardTrader '+euros(v.trader),
    v.guide && 'Guide général '+euros(v.guide), v.missing && v.missing+' sans prix'].filter(Boolean).join(' · ')
}
function selectedLots(c) {
  const grade=$('#filter').value
  return mine && grade!=='all' ? lots(c).filter(row=>row.grade===grade) : lots(c)
}
const cardValue = c => valuation(c,selectedLots(c))
const sortPrice = c => mine ? totalPrice(cardValue(c)) : cataloguePrice(c)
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

async function refreshGuide() {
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

    try { await (await caches.open(storeKey)).put('daily.json',new Response(JSON.stringify(market))) } catch {}
    return 'Guide du '+date(stamp)
  } catch { return 'Guide du '+date(market.date)+' conservé' }
}
async function refresh() {
  $('#refresh').disabled=true
  const previous=snapshot
  let message=''
  try {
    const [guide,latest]=await Promise.all([refreshGuide(),previous?fetchSnapshot(passphrase).catch(()=>null):null])
    if (previous && snapshot===previous) {
      if (latest && latest.asOf>=previous.asOf) {
        snapshot=latest
        message=' · CardTrader du '+date(latest.asOf.slice(0,10))
      } else message=' · CardTrader indisponible, relevé précédent conservé'
    }
    rerender()
    if (detail.open) {
      showOffers(active)
      if (!editor.hidden) preview()
    }
    notify(guide+message)
  } finally { $('#refresh').disabled=false }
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
  $('#filter').innerHTML = mine ? collectionFilters : catalogueFilters
  $('#filter').setAttribute('aria-label',mine?'Filtrer par état':'Filtrer la collection')
  fitLabels()
  $('#catalog').setAttribute('aria-pressed',!mine)
  $('#mine').setAttribute('aria-pressed',mine)
  document.body.classList.remove('drawer')
  sidebar()
  render()
  window.scrollTo(0,0)
}

function banner() {
  showPrices()
  const set = sets.find(s=>s.id===selection)
  const copies = cards.filter(qty)
  const scope = mine ? results : copies.filter(c=>matchSet(c.set))
  const total = set ? set.cards.length : cards.length
  const value = scope.reduce((sum,c)=>valuation(c,selectedLots(c),sum),emptyValue())
  const n=value.count
  $('#count').textContent = copies.reduce((a,c)=>a+qty(c),0)
  $('#date').textContent = 'Guide du '+date(market.date)
  $('#series').textContent = mine ? (set ? title(set) : 'Mon album')+' · '+lang.toUpperCase() : set?.series || 'Catalogue · '+lang.toUpperCase()
  $('h1').textContent = mine ? 'Ma collection' : set ? title(set) : 'Toutes les éditions'
  $('h1').classList.toggle('long',$('h1').textContent.length>23)
  $('#meta').innerHTML = mine ?
    `${icon('book')}${n} exemplaire${n>1?'s':''} <i></i> ${amountLabel(value)}` :
    `${set?.date ? icon('calendar')+date(set.date):icon('stack')+sets.length+' éditions'}<i></i>${total.toLocaleString('fr-FR')} cartes`
  $('#valuation').hidden=!mine || !n
  $('#valuation').textContent=breakdown(value)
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
  const q = norm($('#query').value).replace(/^#/,'')
  const numberOnly = /^\d+$/.test(q)
  const filter = $('#filter').value, sort = $('#sortBy').value
  results = cards.filter(c=> matchSet(c.set) &&
    (mine ? qty(c) && selectedLots(c).length : filter==='all' || Boolean(qty(c))===(filter==='have')) &&
    (!q || (numberOnly ? Number(c.no)===Number(q) : c.text.includes(q))))
  banner()
  if (sort==='name') results.sort((a,b)=>a.name.localeCompare(b.name,lang))
  if (sort==='high'||sort==='low') {
    const dir = sort==='high' ? -1 : 1
    results.sort((a,b)=>((sortPrice(a)??dir*Infinity)-(sortPrice(b)??dir*Infinity))*dir)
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
    const c = results[next], value = mine && cardValue(c), amount = mine ? value.count : qty(c)
    const badges = mine && !digital(c) ? selectedLots(c).map(row=>
      (row.count>1?row.count+'× ':'')+(row.grade==='U'?'À préciser':row.grade)+(row.reverse?' Rev.':'')).join(' · ') : ''
    if (!selection && $('#sortBy').value==='number' && results[next-1]?.set!==c.set)
      html += `<h2 class="group">${esc(title(c.set))} <small>${esc(c.set.date.slice(0,4))}</small></h2>`
    html += `<article data-index="${next}">
      <button class="open" aria-label="Détails de ${esc(c.name)} ${esc(c.no)}">
        ${scan(c)}<span class="caption"><strong>${esc(c.name)}</strong>
        <small>${selection?'':esc(title(c.set))+' · '}#${esc(c.no)}</small>
        ${badges?`<span class="badges" title="${esc(badges)}">${esc(badges)}</span>`:''}</span>
        <b class="price" title="${mine?breakdown(value):privateCatalogue()?'Médiane CardTrader · '+chosenGrade()+' · '+lang.toUpperCase():'Tendance générale'}">${mine?amountLabel(value):money(cataloguePrice(c))}</b>
      </button>
      <button class="add ${amount?'owned':''}" title="${amount?'Gérer les exemplaires':'Ajouter un exemplaire'}" aria-label="${amount?'Gérer les exemplaires de ':'Ajouter ' }${esc(c.name)} ${esc(c.no)}">${amount||icon('plus')}</button>
    </article>`
  }
  gallery.insertAdjacentHTML('beforeend',html)
  $('#more').hidden = next>=results.length
}

// Each row groups copies with the same condition, finish and unit price.
const editor=$('#editor')
const gradeIndex=Object.keys(grades)
function offersURL(c,row) {
  const params=new URLSearchParams({idProduct:c.pid || c.offerID, language:{fr:2,en:1,ja:7}[lang]})
  const cmIndex=['U','M','NM','EX','GD','LP','PL','PO'].indexOf(row.grade)
  if (cmIndex>0) params.set('minCondition',cmIndex)
  if (c.reverse) params.set('isReverseHolo',row.reverse?'Y':'N')
  return 'https://www.cardmarket.com/fr/Pokemon/Products?'+params
}
const decimal = cents => (cents/100).toFixed(2).replace('.',',')
function parseCents(raw) {
  if (!raw.trim()) return null
  const text=raw.trim().replace(/^(?:€|EUR)\s*|\s*(?:€|EUR)$/gi,'')
  if (!/^(?:\d{1,7}|\d{1,3}(?:[ \u00a0\u202f]\d{3}){1,2})([.,]\d{1,2})?$/.test(text)) return NaN
  const n=Math.round(Number(text.replace(/\s/g,'').replace(',','.'))*100)
  return n<=999999999 ? n : NaN
}
// Only parse deliberate pastes of grade/price pairs. Never save the copied text.
function pastedOffers(text) {
  const prices=new Map()
  for (const line of text.trim().split(/\r?\n/)) {
    const pair=line.trim().match(/^(MT|M|NM|EX|GD|LP|PL|PO|SP|MP|HP)\s+(.+)$/i)
    if (!pair) return null
    const grade=pair[1].toUpperCase().replace(/^MT$/,'M')
    const cents=parseCents(pair[2])
    if (!Number.isFinite(cents)) return null
    prices.set(grade,Math.min(prices.get(grade)??Infinity,cents))
  }
  return prices
}
function addLot(c,row) {
  if (!row) {
    row=newLot()
    if (privateCatalogue() && !mine && !digital(c)) {
      row.grade=chosenGrade()
      row.reverse=!!c.reverse && isReverse()
    }
  }
  const block=document.createElement('div')
  block.className='lot'
  block.innerHTML=`<div class="lotTop">
    <label class="select"><select class="grade" aria-label="État de la carte">${gradeOptions}</select></label>
    ${c.reverse?'<label class="select"><select class="finish" aria-label="Finition"><option value="base">Standard</option><option value="reverse">Reverse</option></select></label>':''}
    <button type="button" class="remove" aria-label="Supprimer la ligne" title="Supprimer la ligne">${icon('trash')}</button>
    </div>
    <div class="lotFields">
      <div>Prix personnel<div class="unit"><input inputmode="decimal" class="manual" aria-label="Prix unitaire en euros" placeholder="Facultatif" autocomplete="off">€</div></div>
      <div>Quantité<div class="step"><button type="button" aria-label="Retirer un exemplaire">−</button>
        <input type="number" min="1" max="99999" required aria-label="Quantité" value="${Number(row.count)}">
        <button type="button" aria-label="Ajouter un exemplaire">+</button></div></div>
    </div>
    <div class="offer"><a target="_blank" rel="noopener noreferrer"></a><small></small></div><p class="match" role="status"></p>`
  const get=selector=>block.querySelector(selector)
  const input=get('.manual'), grade=get('.grade'), finish=get('.finish')
  grade.value=row.grade
  if (row.reverse && finish) finish.value='reverse'
  if (row.cents!=null) input.value=decimal(row.cents)
  const count=get('.step input')
  get('.step button').onclick=()=>{ count.stepDown(); preview() }
  get('.step button:last-child').onclick=()=>{ count.stepUp(); preview() }
  get('.remove').onclick=()=>{ block.remove(); preview() }
  let offers
  function matchOffer() {
    const cents=offers?.get(grade.value)
    const prior=input.value
    input.value=cents==null?'':decimal(cents)
    const status=get('.match')
    if (!offers) status.textContent=prior?'Prix effacé. Vérifiez le prix de cette version.':''
    else if (grade.value==='U') status.textContent='Choisissez un état pour comparer les offres.'
    else status.textContent=cents==null?'Aucune offre collée pour cet état.':'Offre la plus basse pour cet état · '+euros(cents)
    preview()
  }
  grade.onchange=matchOffer
  if (finish) finish.onchange=()=>{ offers=null; matchOffer() }
  input.oninput=()=>{ offers=null; get('.match').textContent='' }
  input.onblur=()=>{
    const cents=parseCents(input.value)
    if (Number.isFinite(cents)) input.value=decimal(cents)
  }
  input.onpaste=e=>{
    const text=e.clipboardData.getData('text/plain')
    const parsed=pastedOffers(text)
    if (parsed?.size) {
      e.preventDefault()
      offers=parsed
      matchOffer()
    } else if (text.trim().includes('\n')) {
      e.preventDefault()
      get('.match').textContent='Format non reconnu. Copiez le prix seul ou une offre par ligne, par exemple « NM 1,25 € ».'
    }
  }
  $('#lots').append(block)
  return block
}

function preview() {
  const c=active
  const rows=Array.from($('#lots').children, block=>{
    const get=selector=>block.querySelector(selector)
    const input=get('.manual'), count=get('.step input').valueAsNumber
    const grade=get('.grade').value, reverse=get('.finish')?.value==='reverse'
    const cents=parseCents(input.value)
    const row={count,grade,reverse,cents}
    get('.step button').disabled=!(count>1)
    get('.step button:last-child').disabled=count>=99999
    input.setCustomValidity(Number.isNaN(cents)?'Utilisez un montant en euros, par exemple 1,25.':'')
    const link=get('a')
    link.hidden=!(c.pid || c.offerID)
    if (!link.hidden) {
      link.href=offersURL(c,row)
      link.innerHTML=`Cardmarket ${lang.toUpperCase()} ${icon('out')}`
    }
    const {unit,source,sellers}=autoPrice(c,row)
    input.placeholder=unit!=null ? decimal(unit) : 'Facultatif'
    const suffix=source==='trader'?'CardTrader · '+sellers+' vendeur'+(sellers>1?'s':''):'Guide général'
    get('small').textContent=Number.isNaN(cents)?'Prix invalide':cents!=null?'Prix saisi · '+euros(cents):
      unit!=null?suffix+' · '+euros(unit):oldGrades[grade]?'État Cardmarket uniquement':source==='trader'?'Aucune offre correspondante':'Sans prix'
    return row
  })
  const v=valuation(c,rows)
  const valid=editor.matches(':valid')
  $('#quantity').textContent=Number.isInteger(v.count) && v.count>=0 ? v.count : '—'
  $('#subtotal').textContent=valid ? amountLabel(v) : '—'
  $('#breakdown').textContent=!rows.length ? 'Aucun exemplaire' : !valid ? 'Vérifiez les prix et les quantités.' : breakdown(v)
  $('#save').textContent=!rows.length && qty(c)?'Retirer de ma collection':qty(c)?'Enregistrer':'Ajouter à ma collection'
  $('#save').disabled=!rows.length && !qty(c)
  $('#saveError').textContent=readable?'':'Lecture de la collection impossible sur ce navigateur.'
  return rows
}
editor.oninput=()=>{ editor.dataset.edited='1'; preview() }
editor.onsubmit=e=>{
  e.preventDefault()
  const rows=preview(), id=key(active)
  const updated={...owned}
  if (rows.length) updated[id]=rows
  else delete updated[id]
  try {
    if (!readable) throw Error()
    localStorage.setItem(albumKey,JSON.stringify(updated))
  } catch {
    $('#saveError').textContent='Enregistrement impossible. Vérifiez le stockage de ce navigateur.'
    return
  }
  owned=updated
  detail.close()
  rerender()
  notify(rows.length?'Collection mise à jour.':'Carte retirée de la collection.')
}
function rerender() {
  const limit=next
  render()
  while (next<limit && next<results.length) appendCards()
}
function showEditor(edit) {
  $('#marketView').hidden=edit
  editor.hidden=!edit
  if (detail.open) $('#cardInfo').scrollTop=0
  $('#showMarket').setAttribute('aria-pressed',!edit)
  $('#showCopies').setAttribute('aria-pressed',edit)
  if (edit) {
    $('#unitHint').textContent=snapshot
      ? 'Laissez le prix vide pour suivre la médiane CardTrader. « À préciser » utilise le guide général. Un prix saisi reste prioritaire.'
      : 'Estimation générale Cardmarket sans distinction de langue ni d’état. Déverrouillez « Prix par état » dans le catalogue pour les offres CardTrader.'
    preview()
  }
}
$('#showMarket').onclick=()=>showEditor(false)
$('#showCopies').onclick=$('#addOne').onclick=()=>{
  const finish=editor.querySelector('.finish')
  if (finish && !qty(active) && snapshot && !editor.dataset.edited)
    finish.value=$('#detailFinish').value==='R'?'reverse':'base'
  showEditor(true)
}
$('#another').onclick=()=>{
  const block=addLot(active)
  preview()
  block.querySelector(digital(active)?'.step input':'.grade').focus()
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
  openCard(card,!!e.target.closest('.add'))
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
  const short = {all:mine?'États':'Toutes', high:'Prix ↓', low:'Prix ↑'}
  if (mine) for (const id of gradeIndex) if (id!=='U') short[id]=id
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
function openCard(c,edit=false) {
  active=c
  const url=tcgdex+lang+'/cards/'+encodeURIComponent(c.id)
  $('#detailFinish').value=c.reverse && !mine && privateCatalogue() && isReverse()?'R':'S'
  showOffers(c)
  $('#apiLink').href=url
  $('.visual').innerHTML=scan(c,true)
  $('#reference').textContent=title(c.set)+' · #'+c.no+(c.set.total?'/'+c.set.total:'')+' · '+lang.toUpperCase()
  $('#cardName').textContent=c.name
  $('#artist').textContent=c.set.series
  $('#quantity').textContent=qty(c)
  $('#addOne').innerHTML=qty(c)?icon('book')+' Gérer':icon('plus')+' Ajouter'
  $('#chart').textContent='Chargement de l’historique…'
  $('#ranges').onclick=null
  $('#ranges').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.value==='30'))
  editor.classList.toggle('digital',digital(c))
  $('#copyHint details').open=false
  delete editor.dataset.edited
  $('#lots').replaceChildren()
  if (qty(c)) lots(c).forEach(row=>addLot(c,row))
  else addLot(c)
  showEditor(edit)
  detail.showModal()
  $('#cardInfo').scrollTop=0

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
      if (cm) {
        display([cm.trend,cm.low,cm.avg7,cm.avg30,cm['trend-holo']])
        if (cm.idProduct) {
          c.offerID=cm.idProduct
          if (!editor.hidden) preview()
        }
      }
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
