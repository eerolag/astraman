import type { Asset } from './references.ts'

function ask<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    request.onsuccess = () => ok(request.result)
    request.onerror = () => fail(request.error)
  })
}
function committed(tx: IDBTransaction) {
  return new Promise<void>((ok, fail) => {
    tx.oncomplete = () => ok()
    tx.onabort = tx.onerror = () => fail(tx.error ?? Error('Storage'))
  })
}
let connection: Promise<IDBDatabase> | undefined
function open() {
  return (connection ??= (async () => {
    const request = indexedDB.open('astraman.library', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('index', { keyPath: 'id' })
      request.result.createObjectStore('sounds')
    }
    const db = await ask(request)
    db.onversionchange = () => {
      db.close()
      connection = undefined
    }
    return db
  })())
}
export async function listFiles(): Promise<Asset[]> {
  return ask((await open()).transaction('index').objectStore('index').getAll())
}
export async function readSound(id: string): Promise<ArrayBuffer | undefined> {
  return ask((await open()).transaction('sounds').objectStore('sounds').get(id))
}
export async function saveItem(item: Asset, bytes?: ArrayBuffer) {
  const tx = (await open()).transaction(['index', 'sounds'], 'readwrite')
  tx.objectStore('index').put(item)
  if ((item.type === 'sample' || (item.type === 'code' && item.storedCode)) && bytes)
    tx.objectStore('sounds').put(bytes, item.id)
  return committed(tx)
}
export async function forgetItems(ids: string[]) {
  const tx = (await open()).transaction(['index', 'sounds'], 'readwrite')
  for (const id of ids) {
    tx.objectStore('index').delete(id)
    tx.objectStore('sounds').delete(id)
  }
  return committed(tx)
}
