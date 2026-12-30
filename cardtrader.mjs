// Node 22+ · GET only. No raw offers or credentials are written to disk.
import {readFile, writeFile, rename} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {seal} from './vault.js'

const {CARDTRADER_TOKEN: token, POKEFOLIO_PASSWORD: password} = process.env
const file = name => new URL('./data/'+name, import.meta.url)
const read = async name => JSON.parse(await readFile(file(name+'.json'), 'utf8'))
const grades = new Map(Object.entries({
  mint:'M', 'near mint':'NM', 'slightly played':'SP', 'moderately played':'MP',
  played:'PL', 'heavily played':'HP', poor:'PO', 'poor / damaged':'PO'
}))

async function get(path) {
  for (let attempt=0; attempt<4; attempt++) {
    await wait(180)
    let response
    try {
      response = await fetch('https://api.cardtrader.com/api/v2/'+path, {
        headers:{Authorization:'Bearer '+token.trim()}, redirect:'error', signal:AbortSignal.timeout(120000)
      })
      if (response.ok) return await response.json()
    } catch { /* Retry a timeout or interrupted download without logging sensitive headers. */ }
    const status = response?.status
    if (status===401 || status===403) throw Error('CardTrader /'+path+' (HTTP '+status+'). Vérifier CARDTRADER_TOKEN et les droits d’accès.')
    if (attempt===3 || (status && status<500 && status!==429))
      throw Error('CardTrader /'+path+' : '+(response?.ok?'réponse JSON invalide':status?'HTTP '+status:'erreur réseau')+'.')
    const delay = Number(response?.headers.get('Retry-After')) || 5 * (attempt+1)
    if (delay>180) throw Error('Limite CardTrader atteinte. Réessayer plus tard.')
    await wait(delay*1000)
  }
}

// CardTrader wraps /games in {array:[...]}, but /expansions returns a bare list.
async function getList(path) {
  const data = await get(path)
  const rows = Array.isArray(data) ? data : data?.array
  if (!Array.isArray(rows) || rows.some(row=>!row || typeof row!=='object' || row.id==null))
    throw Error('CardTrader /'+path+' : liste attendue, format inattendu.')
  return rows
}

function addOffers(groups, products, pid, allowed) {
  for (const product of products) {
    const p = product.properties_hash || {}
    if (product.graded || p.graded || p.signed || p.altered || p.first_edition || p.pokemon_first_edition ||
        product.bundle_size>1 || !(product.quantity>0)) continue
    const code = String(p.pokemon_language || p.language || '').toLowerCase()
    const language = code==='jp' ? 'ja' : code
    const grade = grades.get(String(p.condition || '').trim().toLowerCase())
    if (!grade || !allowed.has(pid+'/'+language)) continue
    const reverse = p.pokemon_reverse ?? p.pokemon_reverse_holo ?? false
    if (typeof reverse!=='boolean') continue
    const price = [product.price,product.buyer_price,{cents:product.price_cents,currency:product.price_currency}]
      .find(x=>x?.currency==='EUR' && Number.isSafeInteger(x.cents) && x.cents>0)
    if (!price) continue
    const key = pid+'/'+language+'/'+(reverse?'R':'S')+'/'+grade
    const seller = product.user?.id ?? product.user?.username
    if (seller==null) continue
    if (!groups.has(key)) groups.set(key, new Map())
    const sellers = groups.get(key)
    sellers.set(seller, Math.min(price.cents, sellers.get(seller) ?? Infinity))
  }
}

async function build() {
  if (!token?.trim()) throw Error('Secret CARDTRADER_TOKEN absent.')
  if (!password || password.trim().length<16 || password.trim()===token.trim())
    throw Error('Définir POKEFOLIO_PASSWORD avec au moins 16 caractères, différent du jeton.')
  const {cardtrader,tcgplayer} = await read('links')
  const allowed = new Set(), ids = new Set()
  for (const lang of ['fr','en','ja']) {
    const counts = new Map()
    for (const set of await read(lang)) {
      if (set.series==='Pokémon Pocket') continue
      for (const [, , , pid] of set.cards) if (pid) counts.set(pid, (counts.get(pid)||0)+1)
    }
    // A reference shared by two different cards in one album is unsafe to price.
    for (const [pid,n] of counts) if (n===1) { allowed.add(pid+'/'+lang); ids.add(pid) }
  }
  const games = await getList('games')
  const game = games.find(g=>/pok[eé]mon/i.test(g.name+' '+g.display_name))
  if (!game) throw Error('Jeu Pokémon introuvable.')
  const names = (process.env.CARDTRADER_SETS || '').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean)
  const sets = (await getList('expansions')).filter(s=>Number(s.game_id)===Number(game.id) &&
    (!names.length || names.some(n=>String(s.name).toLowerCase().includes(n))))
  if (!sets.length) throw Error('Aucune édition Pokémon sélectionnée.')
  console.log(sets.length+' édition(s) Pokémon sélectionnée(s).')
  const groups = new Map()
  let matched = 0, fetched = 0
  for (const set of sets) {
    if (!Number.isSafeInteger(Number(set.id))) throw Error('Identifiant d’édition invalide.')
    const blueprints = await getList('blueprints/export?expansion_id='+set.id)
    const links = new Map()
    for (const b of blueprints) {
      // Join through IDs only. Reject conflicts, variant ambiguity and bundles.
      if (b.category_id!=null && Number(b.category_id)!==73) continue
      const cm = [b.card_market_ids].flat().map(Number).filter(x=>ids.has(x))
      const direct = cardtrader[b.id]
      const viaPlayer = tcgplayer[b.tcg_player_id]
      if (direct && viaPlayer && direct!==viaPlayer) continue
      const pid = direct || viaPlayer || (cm.length===1 ? cm[0] : null)
      if (!ids.has(pid) || (cm.length && !cm.includes(pid))) continue
      links.set(b.id, pid)
    }
    if (!links.size) continue
    matched += links.size
    const offers = await get('marketplace/products?expansion_id='+set.id)
    if (!offers || Array.isArray(offers) || typeof offers!=='object' || offers.error_code || offers.errors?.length || offers.error)
      throw Error('CardTrader /marketplace/products : réponse inattendue pour l’édition '+set.id+'.')
    for (const [id,pid] of links) {
      const rows = offers[id] ?? []
      if (!Array.isArray(rows)) throw Error('CardTrader /marketplace/products : liste d’offres attendue pour la carte '+id+'.')
      addOffers(groups, rows, pid, allowed)
    }
    if (++fetched%25===0) console.log(fetched+' éditions traitées.')
  }
  if (!groups.size) throw Error(matched ? 'Aucune offre exploitable. Vérifier la devise EUR, la langue et les états.' : 'Aucune correspondance de carte.')
  const prices = {}
  for (const [key,sellers] of groups) {
    const amounts = [...sellers.values()].sort((a,b)=>a-b)
    const n = amounts.length
    const median = Math.round((amounts[(n-1)>>1]+amounts[n>>1])/2)
    prices[key] = [median, amounts[0], n]
  }
  const bytes = await seal({asOf:new Date().toISOString(), prices}, password)
  await writeFile(file('cardtrader.bin.tmp'), new Uint8Array(bytes))
  await rename(file('cardtrader.bin.tmp'), file('cardtrader.bin'))
  console.log(fetched+' éditions, '+matched+' références reliées, '+Object.keys(prices).length+' prix chiffrés.')
}

build().catch(error=>{ console.error(error.message); process.exitCode=1 })
