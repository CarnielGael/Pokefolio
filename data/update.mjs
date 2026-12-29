// Optional catalogue rebuild from the project root: node data/update.mjs (Node 22+).
// The site runs independently of this file. Keep existing mappings for regional promos.
import { readFile, writeFile, rename } from 'node:fs/promises'
const file = name => new URL(name+'.json',import.meta.url)
const api = 'https://api.tcgdex.net/v2/'
const mirror = 'https://raw.githubusercontent.com/ZyzyThePizi/pokemon-price-data/main/catalog/v2/'
const path = url => (url || '').replace('https://assets.tcgdex.net/','')
async function get(url) {
  const res = await fetch(url,{signal:AbortSignal.timeout(60000)})
  if (!res.ok) throw Error(url+' HTTP '+res.status)
  return res.json()
}

// Weekly bulk export of TCGdex product IDs. Japanese Neo sets have an extra prefix.
async function links(lang) {
  const {fields,rows} = await get(mirror+'cards-'+lang+'.json')
  if (fields[12]!=='variants') throw Error('Unexpected catalogue format')
  return new Map(rows.map(row => [row[0].replace(/^ja-neo/,'neo'),row]))
}
const [western,japan,guide] = await Promise.all([links('en'),links('ja'),
  get('https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json')])
const output = {}, products = new Set(), english = new Map()
for (const lang of ['en','fr','ja']) {
  const root = api+lang+'/'
  const saved = JSON.parse(await readFile(file(lang),'utf8'))
  const old = new Map(saved.map(s=>[s.id,s]))
  const [sets,cards] = await Promise.all([get(root+'sets'),get(root+'cards')])
  if (cards.length < saved.reduce((n,s)=>n+s.cards.length,0)*.95) throw Error('Incomplete catalogue')
  const metadata = new Map(sets.map(s=>[s.id,s]))
  const groups = new Map()
  for (const card of cards) {
    const id = card.id.slice(0,-card.localId.length-1)
    if (!groups.has(id)) {
      const prior = old.get(id), set = metadata.get(id) || prior
      const info = prior || await get(root+'sets/'+encodeURIComponent(id))
      groups.set(id,{id,name:set?.name || info.name,series:prior?.series || info.serie.name,
        date:prior?.date || info.releaseDate,logo:path(set?.logo),total:set?.cardCount?.official || info.total,cards:[]})
    }
    const group = groups.get(id)
    const row = (lang==='ja'?japan:western).get(card.id)
    const variants = row?.[12] || []
    const primary = variants.find(([type,p])=>p && ['n','h','x'].includes(type)) || variants.find(v=>v[1])
    const prev = old.get(id)?.cards.find(c=>c[0]===card.localId)
    const pid = primary?.[1] || prev?.[3] || null
    const src = path(card.image) || row?.[11] || (lang==='fr' && english.get(card.id)) || prev?.[2] || ''
    if (lang==='en') english.set(card.id,src)
    const entry = [card.localId,card.name,src,pid]
    if (pid) products.add(pid)
    if (pid && variants.some(([type,p])=>p===pid && type==='r')) entry.push(1)
    group.cards.push(entry)
  }
  output[lang]=[...groups.values()].sort((a,b)=>b.date.localeCompare(a.date))
  console.log(lang, groups.size, 'sets,',cards.length,'cards')
}
const prices={}
for (const p of guide.priceGuides)
  if (products.has(p.idProduct)) prices[p.idProduct]=[p.trend,p.low,p.avg7,p.avg30,p['trend-holo']]
if (guide.version!==1 || Object.keys(prices).length<products.size*.9) throw Error('Incomplete guide')
output.market={date:guide.createdAt.slice(0,10),prices}
for (const [name,data] of Object.entries(output)) await writeFile(file(name+'.new'),JSON.stringify(data))
for (const name of Object.keys(output)) await rename(file(name+'.new'),file(name))
console.log('Price guide',output.market.date,Object.keys(prices).length,'products')
