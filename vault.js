// One format shared by Node and the browser. The password never leaves the tab.
const utf8 = new TextEncoder()
async function keyFor(password, salt, use) {
  const base = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    {name:'PBKDF2', hash:'SHA-256', salt, iterations:600000}, base,
    {name:'AES-GCM', length:256}, false, [use])
}

// Random salt (16 bytes), IV (12 bytes), then ciphertext with its authentication tag.
export async function seal(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await keyFor(password, salt, 'encrypt')
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, utf8.encode(JSON.stringify(data)))
  return new Blob([salt, iv, ciphertext]).arrayBuffer()
}

export async function unseal(bytes, password) {
  const key = await keyFor(password, bytes.slice(0,16), 'decrypt')
  const clear = await crypto.subtle.decrypt({name:'AES-GCM', iv:bytes.slice(16,28)}, key, bytes.slice(28))
  return JSON.parse(new TextDecoder().decode(clear))
}
