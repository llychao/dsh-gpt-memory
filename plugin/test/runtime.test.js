import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'
import { configure, processDraft, clearHistory, infer } from '../lib/runtime.js'
import { listMemories, saveMemory, searchMemories } from '../lib/memory.js'
import { similarities } from '../lib/semantic.js'

test('automatic correction keeps identity, persists across unrelated prompts and counts recalls', async () => {
  const db = new Map()
  assert.match(await processDraft(db, '我偏好中文回答'), /已保存/)
  const [first] = await listMemories(db)
  assert.match(await processDraft(db, '更正一下，默认用英文回答'), /已更新/)
  assert.match(await processDraft(db, '帮忙写封邮件'), /英文/)
  const items = await listMemories(db)
  assert.equal(items.length, 1)
  assert.equal(items[0].id, first.id)
  assert.equal(items[0].uses, 1)
})

test('personal facts update independently and reject transient or sensitive text', async () => {
  const db = new Map()
  for (const text of ['我叫阿林', '我住在北京', '我现在住在上海']) await processDraft(db, text)
  const items = await listMemories(db)
  assert.equal(items.length, 2)
  assert.match(JSON.stringify(items), /上海/)
  assert.doesNotMatch(JSON.stringify(items), /北京/)
  for (const text of ['我喜欢的密码是abc', '这次请用英文', '我住在哪里？', '不要记住我叫张三']) assert.equal(infer(text), null)
})

test('history opt-in, independent retrieval, clear and sensitive exclusions', async () => {
  const db = new Map()
  await processDraft(db, '未启用时的内容')
  await configure(db, { history: true, saved: false })
  assert.equal(await processDraft(db, '上次讨论了什么'), '')
  await processDraft(db, '火星计划将在十月发布')
  await processDraft(db, '密码abc')
  assert.match(await processDraft(db, '继续火星计划'), /十月/)
  assert.doesNotMatch(JSON.stringify([...db]), /密码|未启用/)
  await clearHistory(db)
  assert.equal(await processDraft(db, '之前说了什么'), '')
})

test('temporary mode prevents memory reads, writes and all model tools', async () => {
  const db = new Map()
  await configure(db, { temporary: true, history: true })
  const tools = []
  let before
  apply({ tools: { register: t => tools.push(t) }, inject([key], fn) {
    if (key === 'dshGo') fn({ dshGo: { storage: db, panel() {}, onBeforeSend(cb) { before = cb } } })
  } })
  assert.deepEqual(await before({ text: '记住我叫张三' }), { allow: true })
  assert.equal(tools.length, 7)
  const args = { memory_save: { title: 'A', content: 'B' }, memory_search: { query: 'A' },
    memory_forget_candidates: { query: 'A' }, memory_import: { json: '{}' }, memory_delete: { id: 'a' } }
  for (const tool of tools) await assert.rejects(async () => tool.execute(args[tool.name] || {}), /暂停/)
  assert.equal(db.size, 1)
})

test('plain DSH admits user text only, preserves other message blocks', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const home = await mkdtemp('/tmp/dsh-test-')
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(home, { recursive: true })
  })
  let hook
  apply({ tools: { register() {} }, inject() {}, on(name, cb) { if (name === 'agent/pre-step') hook = cb } })
  const send = async (text, kind = 'user') => (await hook({}, async () => ({ kind: 'enter', messages: [
    { role: 'user', source: { kind }, content: [{ type: 'text', text }] }
  ] }))).messages[0].content
  assert.equal((await send('我叫小王', 'system')).length, 1)
  assert.equal((await send('我叫小明')).length, 2)
  assert.match((await send('我的名字是什么'))[1].text, /小明/)
})

test('vector similarity handles paraphrases and unavailable model', async () => {
  const items = [{ id: 'a', title: '早餐', content: '燕麦' }, { id: 'b', title: '语言', content: '中文' }]
  const scores = await similarities('morning meal', items, async () => ({
    ok: true, json: async () => ({ embeddings: [[1, 0], [1, 0], [0, 1]] })
  }))
  assert.deepEqual([...scores], [['a', 1]])
  assert.equal((await similarities('test', items, async () => { throw Error() })).size, 0)
})

test('manual importance can decrease and ranking accounts for age and usage', async () => {
  const db = new Map()
  const a = await saveMemory(db, { title: 'A', content: 'DSH 一', importance: 5 })
  await saveMemory(db, { ...a, importance: 1 })
  await saveMemory(db, { title: 'B', content: 'DSH 二', importance: 2 })
  assert.equal((await searchMemories(db, 'DSH'))[0].title, 'B')
  const rows = db.get('memories.v2')
  Object.assign(rows.find(m => m.title === 'A'), { uses: 20 })
  rows.find(m => m.title === 'B').updatedAt = 1
  assert.equal((await searchMemories(db, 'DSH'))[0].title, 'A')
})

test('native notification uses host toast without rewriting the draft', async () => {
  const db = new Map()
  assert.deepEqual(await processDraft(db, '我叫小雨', undefined, true), { warning: '已保存长期记忆' })
  assert.deepEqual(await processDraft(db, '以后叫我阿雨', undefined, true), { warning: '已更新长期记忆' })
})

test('workflow changes update one dimension without overwriting the editor', async () => {
  const db = new Map()
  for (const text of ['我主要用 VS Code', '我主要用Python', '我主要用Rust']) await processDraft(db, text)
  const items = await listMemories(db)
  assert.equal(items.length, 2)
  assert.match(JSON.stringify(items), /Rust/)
  assert.equal(infer('详细解释这个项目'), null)
})
