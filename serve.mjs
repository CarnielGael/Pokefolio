// Local preview only. Serve the same public files as the Pages site.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'

const types = {
  html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript',
  json:'application/json', bin:'application/octet-stream',
  webp:'image/webp', svg:'image/svg+xml', woff2:'font/woff2', txt:'text/plain'
}
const routes = new Set([
  '/index.html', '/style.css', '/app.js', '/vault.js', '/data/cardtrader.bin',
  '/data/fr.json', '/data/en.json', '/data/ja.json', '/data/market.json',
  '/data/sample.json', '/data/TCGdex-LICENSE.txt', '/assets/OFL.txt',
  '/assets/dm.woff2', '/assets/ball.svg', '/assets/sky.webp'
])

const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? '/index.html' : path
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return res.writeHead(405, {Allow:'GET, HEAD'}).end()
  if (!routes.has(file) && !/^\/assets\/151\/[\w.-]+\.webp$/.test(file))
    return res.writeHead(404).end()

  try {
    const data = await readFile(new URL('.'+file, import.meta.url))
    res.writeHead(200, {'Content-Type':types[file.split('.').pop()], 'Cache-Control':'no-store'})
    res.end(data)
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end()
  }
})
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Le port 5500 est occupé. Fermez Live Server ou le serveur déjà lancé.' : error.message)
  process.exitCode = 1
})
server.listen(5500, '127.0.0.1', () => console.log('Pokéfolio · http://127.0.0.1:5500/ · Ctrl+C pour arrêter'))
