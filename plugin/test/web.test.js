import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createGuard, createWebHandlers, registerWebRoutes } from '../lib/web.js'
import { STORAGE_KEY } from '../lib/memory.js'
import { createFileStorage } from '../lib/storage.js'

function fakeStorage() {
  const data = new Map()
  return {
    data,
    async get(key) { return data.get(key) },
    async set(key, value) { data.set(key, structuredClone(value)) }
  }
}

async function call(handler, { method = 'GET', url = '/', body } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = url
  req.headers = { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' }
  let status = 0
  let raw = ''
  const res = {
    writeHead(code) { status = code },
    end(chunk) { if (chunk !== undefined) raw += String(chunk) }
  }
  await handler(req, res)
  return { status, body: raw ? JSON.parse(raw) : null }
}

test('Web handlers expose the same memory lifecycle as the tools', async () => {
  const storage = fakeStorage()
  const api = createWebHandlers(() => storage)
  assert.equal((await call(api.list)).body.memories.length, 0)
  const saved = await call(api.save, {
    method: 'POST',
    body: { category: 'preference', title: '回答语言', content: '默认使用简体中文', importance: 5 }
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.ok, true)
  const id = saved.body.memory.id
  assert.equal((await call(api.list)).body.memories.length, 1)
  assert.equal((await call(api.search, { url: '/search?q=%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87' })).body.memories[0].id, id)
  const exported = await call(api.exportBackup)
  assert.equal(exported.body.backup.schemaVersion, 2)
  assert.equal(exported.body.backup.memories.length, 1)
  const imported = await call(api.importBackup, { method: 'POST', body: { json: JSON.stringify(exported.body.backup) } })
  assert.equal(imported.body.ok, true)
  assert.equal(imported.body.total, 1)
  const removed = await call(api.remove, { method: 'POST', body: { id } })
  assert.equal(removed.body.deleted, true)
  assert.equal((await call(api.list)).body.memories.length, 0)
})

test('Web handlers reject invalid operations and unavailable storage with useful errors', async () => {
  const api = createWebHandlers(() => null)
  await assert.rejects(() => call(api.list), (error) => error.status === 503)
  const storage = fakeStorage()
  const jsonApi = createWebHandlers(() => storage)
  await assert.rejects(() => call(jsonApi.save, { method: 'POST' }), /标题和内容不能为空/)
  await assert.rejects(() => call(jsonApi.list, { method: 'POST' }), /method not allowed/)
})

test('Web route guard accepts peers and local origins, rejects foreign origins', () => {
  const guard = createGuard({ get: () => undefined })
  assert.equal(guard({ headers: {} }, { user: 'llychao' }), null)
  assert.equal(guard({ headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' } }), null)
  assert.equal(guard({ headers: {} }), null)
  assert.equal(guard({ headers: { origin: 'https://evil.example' } }).code, 403)
  assert.equal(guard({ headers: { 'sec-fetch-site': 'cross-site' } }).code, 403)
  assert.equal(guard({ headers: { host: 'evil.example' } }).code, 403)
  const legacy = createGuard({ get: () => ({ requestRejection: () => 401 }) })
  assert.equal(legacy({ headers: {} }).code, 401)
})

test('file storage persists memories for plain DSH Web profiles', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'dsh-gpt-memory-'))
  try {
    const first = createFileStorage({ dshHome: home, profile: 'web' })
    await first.set('memories.v2', [{ id: 'm1', title: '测试', content: '持久化', category: 'project', importance: 4, createdAt: 1, updatedAt: 2 }])
    const second = createFileStorage({ dshHome: home, profile: 'web' })
    const value = await second.get('memories.v2')
    assert.equal(value[0].title, '测试')
    assert.equal(await second.get('missing'), undefined)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('memory list stays in shared STORAGE_KEY slot', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'dsh-gpt-memory-'))
  try {
    const storage = createFileStorage({ dshHome: home, profile: 'web' })
    await storage.set(STORAGE_KEY, [{ id: 'm1', title: '测试' }])
    assert.equal((await storage.get(STORAGE_KEY))[0].id, 'm1')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('Web controls validate flags, persist and clear history separately', async () => {
  const db = fakeStorage()
  const handlers = createWebHandlers(() => db)
  await call(handlers.settings, { method: 'POST', body: { saved: false, history: true } })
  assert.equal((await db.get('controls.v1')).saved, false)
  await assert.rejects(call(handlers.settings, { method: 'POST', body: { saved: 'false' } }), /无效/)
  await db.set('history.v1', ['test'])
  await call(handlers.clearHistory, { method: 'POST', body: {} })
  assert.deepEqual(await db.get('history.v1'), [])
})

test('history can be reviewed and individually deleted, including legacy timestamps', async () => {
  const db = fakeStorage()
  const api = createWebHandlers(() => db)
  await db.set('history.v1', [{ id: '123', content: '旧记录', updatedAt: 123 }, { id: 'abc', content: '保留', updatedAt: 456 }])
  const remove = id => call(api.deleteHistoryEntry, { method: 'POST', body: { id } })
  await assert.rejects(remove(''), /ID/)
  assert.equal((await remove('123')).body.deleted, true)
  assert.equal((await remove('123')).body.deleted, false)
  assert.deepEqual((await call(api.history)).body.entries.map(x => x.content), ['保留'])
  await assert.rejects(call(api.deleteHistoryEntry), /method/i)
})

test('stale mobile tabs cannot write or export after a project switch', async () => {
  const db = fakeStorage()
  const routes = {}
  registerWebRoutes({ inject(_, fn) {
    fn({ effect: cb => cb(), webServer: { register: r => { routes[r.path] = r.handler } } })
  } }, () => db)
  const api = suffix => routes['/dsh-gpt-memory/' + suffix]
  const switched = await call(api('project'), { method: 'POST', body: { active: '', name: '火星' } })
  assert.equal(switched.status, 200)
  assert.equal((await call(api('memories'))).body.projects.active, '火星')
  assert.equal((await call(api('save'), { method: 'POST', body: { title: '旧', content: '内容' } })).status, 409)
  assert.equal((await call(api('export'))).status, 409)
  assert.equal((await call(api('memories'))).body.memories.length, 0)
})
