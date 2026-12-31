import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeStore } from '../lib/storage.js'

const rows = Array.from({ length: 60 }, (_, i) => ({ id: i, content: '长'.repeat(1900) }))
const key = 'memories.v2'

test('native chunks round trip UTF-8 data and shrink back to one legacy record', async () => {
  const db = new Map([[key, rows.slice(0, 1)]])
  const store = nativeStore(db)
  assert.deepEqual(await store.get(key), rows.slice(0, 1))
  await store.set(key, rows)
  assert.ok(db.size > 2)
  for (const value of db.values()) assert.ok(Buffer.byteLength(JSON.stringify(value)) < 65536)
  assert.deepEqual(await nativeStore(db).get(key), rows)
  await Promise.all([store.set(key, rows.slice(0, 40)), store.set(key, rows.slice(0, 1))])
  assert.equal(db.size, 1)
  assert.deepEqual(db.get(key), rows.slice(0, 1))
})

test('old manifest survives quota errors writing a chunk or publishing the manifest', async () => {
  const db = new Map()
  await nativeStore(db).set(key, rows)
  const before = structuredClone(db)
  for (const failure of [2, 7]) {
    let calls = 0
    const store = nativeStore({
      get: k => db.get(k), delete: k => db.delete(k),
      set(k, value) {
        if (++calls === failure) throw Error('quota-exceeded')
        db.set(k, value)
      }
    })
    await assert.rejects(store.set(key, [...rows].reverse()), /quota/)
    assert.deepEqual(db, before)
    assert.deepEqual(await store.get(key), rows)
  }
  db.delete(db.get(key).parts[0])
  await assert.rejects(nativeStore(db).get(key), /缺少/)
})

test('interrupted writes leave orphan chunks that the next write reclaims', async () => {
  const db = new Map([[key, rows.slice(0, 1)], [key + '.part.interrupted', rows.slice(1, 2)]])
  const store = nativeStore({
    list: prefix => [...db.keys()].filter(k => k.startsWith(prefix)),
    get: k => db.get(k), set: (k, v) => db.set(k, v), delete: k => db.delete(k)
  })
  assert.deepEqual(await store.get(key), rows.slice(0, 1))
  await store.set(key, [])
  assert.equal(db.size, 1)
})
