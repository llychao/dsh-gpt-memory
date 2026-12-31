import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, panelView } from '../lib/index.js'
import { saveMemory, listMemories } from '../lib/memory.js'
import { configure, processDraft, listHistory } from '../lib/runtime.js'
import { currentScope, selectProject, scopeFor } from '../lib/projects.js'
import { reviewHistory } from '../lib/review.js'

test('legacy space, project history and saved records stay separate, controls shared', async () => {
  const root = new Map()
  await configure(root, { history: true })
  await processDraft(root, '我叫阿林')
  await selectProject(root, '火星', '')
  const mars = await currentScope(root)
  assert.equal((await listMemories(mars)).length, 0)
  await processDraft(mars, '发射日期是周三')
  assert.equal((await listHistory(mars)).length, 1)
  await selectProject(root, '金星', '火星')
  assert.equal(await processDraft(await currentScope(root), '继续'), '')
  assert.match(await processDraft(mars, '继续'), /周三/)
  await assert.rejects(selectProject(root, '旧页面', '火星'), /刷新/)
  await selectProject(root, '', '金星')
  assert.equal((await listMemories(await currentScope(root)))[0].content, '我叫阿林')
  assert.equal((await listHistory(root)).length, 0)
})

test('tool calls and native drafts resolve the same project', async () => {
  const root = new Map()
  const tools = {}
  let before
  apply({ tools: { register: t => { tools[t.name] = t } }, inject([key], fn) {
    if (key === 'dshGo') fn({ dshGo: { storage: root, panel() {}, onBeforeSend(cb) { before = cb } } })
  } })
  await selectProject(root, 'A', '')
  await before({ text: '我叫小王' })
  assert.equal((await tools.memory_list.execute({})).count, 1)
  await selectProject(root, 'B', 'A')
  assert.equal((await tools.memory_list.execute({})).count, 0)
  await tools.memory_save.execute({ title: '项目', content: '周五上线' })
  assert.equal((await listMemories(scopeFor(root, 'B')))[0].content, '周五上线')
})

test('native phone layout shows eight previews, page controls, and detail before deletion', () => {
  const state = { active: '', names: [''] }
  const items = Array.from({ length: 19 }, (_, i) => ({ id: String(i), title: '题'.repeat(90), content: '文'.repeat(1500) }))
  const render = nav => panelView(items, {}, state, nav).children
  assert.equal(render({})[3].items.length, 8)
  assert.equal(render({ page: 2 })[3].items.length, 3)
  assert.doesNotMatch(JSON.stringify(render({})), /确认删除/)
  assert.match(JSON.stringify(render({ detail: '3' })), /确认删除/)
  assert.equal(render({ detail: '3' })[3].text.length, 1500)
})

test('AI review uses bounded local input, rejects secrets and never writes without approval', async () => {
  const db = new Map()
  await configure(db, { history: true })
  await processDraft(db, '项目周五上线')
  const rows = await reviewHistory(db, async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    assert.match(options.body, /周五/)
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({
      facts: [{ title: '密码', content: 'abc' }, { title: '工作', content: '开发' }],
      summary: '周五发布'
    }) } }) }
  })
  assert.deepEqual(rows.map(m => m.category), ['profile', 'recap'])
  assert.deepEqual(await listMemories(db), [])
  await saveMemory(db, rows[1])
  assert.match(await processDraft(db, '继续'), /周五发布/)
  await configure(db, { temporary: true })
  await assert.rejects(reviewHistory(db), /临时聊天/)
})

test('misclassified release dates cannot become a lasting profile preference', async () => {
  const db = new Map()
  await configure(db, { history: true })
  await processDraft(db, '星河版本改为周五发布')
  const rows = await reviewHistory(db, async () => ({ ok: true, json: async () => ({
    message: { content: JSON.stringify({
      facts: [{ title: '星河版本计划', content: '周二发布' }, { title: '工作偏好', content: '先跑测试' }],
      summary: '周五发布'
    }) }
  }) }))
  assert.deepEqual(rows.map(m => m.content), ['先跑测试', '周五发布'])
})

test('review keeps the latest explicit schedule when the model omits the date', async () => {
  const db = new Map()
  await configure(db, { history: true })
  await processDraft(db, '项目周二发布')
  await processDraft(db, '项目发版日期改为周五，下一步是验证手机界面')
  const rows = await reviewHistory(db, async () => ({ ok: true, json: async () => ({
    message: { content: JSON.stringify({ facts: [], summary: '下一步是验证手机界面' }) }
  }) }))
  assert.match(rows[0].content, /排期原文：项目发版日期改为周五/)
  assert.doesNotMatch(rows[0].content, /周二/)
})
