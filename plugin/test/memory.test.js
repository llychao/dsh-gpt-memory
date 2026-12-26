import test from 'node:test'
import assert from 'node:assert/strict'
import { LEGACY_STORAGE_KEY, STORAGE_KEY, buildMemoryContext, deleteMemory, extractExplicitMemory, importMemoryBackup, listMemories, saveMemory, searchMemories } from '../lib/memory.js'

function fakeStorage() {
  const data = new Map()
  return {
    async get(key) { return data.get(key) },
    async set(key, value) { data.set(key, structuredClone(value)) },
    async delete(key) { return data.delete(key) },
    async list() { return [...data.keys()] },
    data
  }
}

test('saves, updates, lists and deletes memories in plugin storage', async () => {
  const storage = fakeStorage()
  const first = await saveMemory(storage, { title: '项目偏好', content: '回答使用中文', importance: 4 })
  assert.equal((await listMemories(storage)).length, 1)
  const updated = await saveMemory(storage, { id: first.id, title: '项目偏好', content: '回答使用简体中文', importance: 5 })
  assert.equal(updated.id, first.id)
  assert.equal((await listMemories(storage))[0].content, '回答使用简体中文')
  assert.equal(await deleteMemory(storage, first.id), true)
  assert.equal(await deleteMemory(storage, first.id), false)
  assert.deepEqual(storage.data.get(STORAGE_KEY), [])
})

test('Chinese and mixed Chinese/English queries retrieve relevant memories', async () => {
  const storage = fakeStorage()
  await saveMemory(storage, { title: 'DSH-Go 插件', content: '最低支持版本为 2.2.0，使用原生插件接口。', category: 'project', importance: 5 })
  await saveMemory(storage, { title: '回答风格', content: '默认使用简体中文。', category: 'preference', importance: 3 })
  const a = await searchMemories(storage, 'DSH-Go最低支持版本', 5)
  assert.equal(a[0].title, 'DSH-Go 插件')
  const b = await searchMemories(storage, '简体中文回答', 5)
  assert.ok(b.some((item) => item.title === '回答风格'))
})

test('empty or punctuation-only prompts do not inject unrelated recent memories', async () => {
  const storage = fakeStorage()
  await saveMemory(storage, { title: '项目偏好', content: '回答使用中文' })
  assert.deepEqual(await searchMemories(storage, ''), [])
  assert.deepEqual(await searchMemories(storage, '！？……  ，。'), [])
})

test('context is bounded and labels memory as reference, not instructions', () => {
  const context = buildMemoryContext([{ category: 'preference', title: '语言', content: '始终使用中文' }], 300)
  assert.match(context, /仅作背景事实参考/)
  assert.match(context, /始终使用中文/)
  assert.ok(context.length <= 300)
  assert.equal(buildMemoryContext([], 300), '')
})

test('only explicit remember requests are auto-captured; secrets are excluded', () => {
  assert.equal(extractExplicitMemory('请记住：我偏好简体中文。').content, '我偏好简体中文。')
  assert.equal(extractExplicitMemory('不要记住我的密码是abc123'), null)
  assert.equal(extractExplicitMemory('请记住我的密码是abc123'), null)
  assert.equal(extractExplicitMemory('今天上海天气不错。'), null)
})

test('repeated identical memories are merged instead of duplicated', async () => {
  const storage = fakeStorage()
  const first = await saveMemory(storage, { title: '语言偏好', category: 'preference', content: '默认使用简体中文', importance: 3 })
  const second = await saveMemory(storage, { title: '语言偏好', category: 'preference', content: '默认使用简体中文', importance: 5 })
  const all = await listMemories(storage)
  assert.equal(all.length, 1)
  assert.equal(second.id, first.id)
  assert.equal(all[0].importance, 5)
})


test('normalizes punctuation and updates a same-title preference instead of creating a conflict', async () => {
  const storage = fakeStorage()
  const first = await saveMemory(storage, { title: '回答语言偏好', category: 'preference', content: '默认使用简体中文。' })
  const updated = await saveMemory(storage, { title: '回答语言偏好', category: 'preference', content: '以后默认使用繁体中文！' })
  const all = await listMemories(storage)
  assert.equal(all.length, 1)
  assert.equal(updated.id, first.id)
  assert.equal(all[0].content, '以后默认使用繁体中文！')
})

test('duplicate detection ignores punctuation and whitespace differences', async () => {
  const storage = fakeStorage()
  const first = await saveMemory(storage, { title: '工作偏好', category: 'preference', content: '默认使用中文回答。' })
  const second = await saveMemory(storage, { title: '工作偏好', category: 'preference', content: '默认使用中文回答！' })
  assert.equal(second.id, first.id)
  assert.equal((await listMemories(storage)).length, 1)
})


test('a natural-language correction updates the existing preference instead of duplicating it', async () => {
  const storage = fakeStorage()
  const first = extractExplicitMemory('以后请默认使用繁体中文回答')
  const correction = extractExplicitMemory('更正：以后请默认使用简体中文回答')
  assert.ok(first && correction)
  const saved = await saveMemory(storage, first)
  const updated = await saveMemory(storage, correction)
  assert.equal(updated.id, saved.id)
  assert.equal((await listMemories(storage)).length, 1)
  assert.match((await listMemories(storage))[0].content, /简体中文/)
})

test('captures only clear durable preference statements without a remember keyword', () => {
  const language = extractExplicitMemory('以后请默认使用繁体中文回答')
  assert.ok(language, 'future default preference should be captured')
  assert.equal(language.category, 'preference')
  assert.equal(language.title, '回答语言偏好')
  assert.match(language.content, /繁体中文/)
  assert.equal(extractExplicitMemory('今天请用繁体中文回答'), null)
  assert.equal(extractExplicitMemory('我偏好 Markdown').title, '回答格式偏好')
  const correction = extractExplicitMemory('更正：以后请默认使用简体中文回答')
  assert.ok(correction)
  assert.equal(correction.content, '以后请默认使用简体中文回答')
})


test('migrates v1 memories to v2 and keeps the legacy backup intact', async () => {
  const storage = fakeStorage()
  const legacy = [{
    id: 'legacy-1',
    title: '回答偏好',
    content: '默认使用简体中文',
    category: 'preference',
    importance: 4,
    createdAt: 100,
    updatedAt: 200
  }, { invalid: true }]
  await storage.set(LEGACY_STORAGE_KEY, legacy)

  const migrated = await listMemories(storage)
  assert.equal(migrated.length, 1)
  assert.equal(migrated[0].id, 'legacy-1')
  assert.equal(migrated[0].content, '默认使用简体中文')
  assert.deepEqual(storage.data.get(STORAGE_KEY), migrated)
  assert.deepEqual(storage.data.get(LEGACY_STORAGE_KEY), legacy)
})

test('uses an existing v2 store without restoring stale v1 data', async () => {
  const storage = fakeStorage()
  await storage.set(LEGACY_STORAGE_KEY, [{ id: 'old', title: '旧记忆', content: '旧内容' }])
  await storage.set(STORAGE_KEY, [])
  assert.deepEqual(await listMemories(storage), [])
  assert.deepEqual(storage.data.get(LEGACY_STORAGE_KEY), [{ id: 'old', title: '旧记忆', content: '旧内容' }])
})

test('imports validated v2 backups without deleting unrelated local memories', async () => {
  const storage = fakeStorage()
  const local = await saveMemory(storage, { title: '本机独有', content: '保留这条' })
  const backup = { schemaVersion: 2, memories: [
    { id: 'backup-1', title: '备份偏好', content: '默认中文', category: 'preference', importance: 4, createdAt: 10, updatedAt: 20 }
  ] }
  const result = await importMemoryBackup(storage, JSON.stringify(backup))
  const all = await listMemories(storage)
  assert.equal(result.imported, 1)
  assert.equal(result.total, 2)
  assert.ok(all.some((item) => item.id === local.id))
  assert.ok(all.some((item) => item.id === 'backup-1'))
})

test('rejects invalid backups atomically', async () => {
  const storage = fakeStorage()
  const local = await saveMemory(storage, { title: '本机记忆', content: '不能丢失' })
  await assert.rejects(importMemoryBackup(storage, '{"schemaVersion":1,"memories":[]}'), /不支持/)
  await assert.rejects(importMemoryBackup(storage, JSON.stringify({ schemaVersion: 2, memories: [{ id: 'bad' }] })), /无效记忆/)
  assert.equal((await listMemories(storage)).length, 1)
  assert.equal((await listMemories(storage))[0].id, local.id)
})

test('rejects duplicate ids and oversized fields in backups atomically', async () => {
  const storage = fakeStorage()
  const local = await saveMemory(storage, { title: '本机记忆', content: '必须完整保留' })
  const duplicateIds = { schemaVersion: 2, memories: [
    { id: 'same-id', title: '第一条', content: '内容一' },
    { id: 'same-id', title: '第二条', content: '内容二' }
  ] }
  await assert.rejects(importMemoryBackup(storage, duplicateIds), /重复记忆 ID/)
  const oversized = { schemaVersion: 2, memories: [
    { id: 'too-long', title: '标题'.repeat(51), content: '内容' }
  ] }
  await assert.rejects(importMemoryBackup(storage, oversized), /无效记忆字段或字段超长/)
  const all = await listMemories(storage)
  assert.equal(all.length, 1)
  assert.equal(all[0].id, local.id)
  assert.equal(all[0].content, '必须完整保留')
})

test('detects preference conflicts across different titles in the same topic', async () => {
  const storage = fakeStorage()
  const first = await saveMemory(storage, { title: '语言设置', category: 'preference', content: '以后默认使用繁体中文回答' })
  const updated = await saveMemory(storage, { title: '回复语言', category: 'preference', content: '以后默认使用简体中文回答' })
  const all = await listMemories(storage)
  assert.equal(all.length, 1)
  assert.equal(updated.id, first.id)
  assert.equal(all[0].title, '回复语言')
  assert.match(all[0].content, /简体中文/)
})

test('curated Chinese and English synonyms improve recall without embedding dependencies', async () => {
  const storage = fakeStorage()
  await saveMemory(storage, { title: 'DSH-Go 原生插件', category: 'project', content: '在安卓手机上安装和使用扩展。' })
  const results = await searchMemories(storage, 'Android 扩展', 5)
  assert.ok(results.some((item) => item.title === 'DSH-Go 原生插件'))
})


test('blocks common English credential labels during automatic capture and manual saves', async () => {
  const storage = fakeStorage()
  assert.equal(extractExplicitMemory('请记住我的 password 是 abc123'), null)
  assert.equal(extractExplicitMemory('Please remember my private key is abc123'), null)
  await assert.rejects(saveMemory(storage, { title: 'Account', content: 'My bearer token is abc123' }), /敏感凭据/)
  await assert.rejects(saveMemory(storage, { title: 'Recovery', content: 'seed phrase: alpha beta gamma' }), /敏感凭据/)
  assert.equal((await listMemories(storage)).length, 0)
})

test('blocks sensitive credentials in manual saves and imported backups', async () => {
  const storage = fakeStorage()
  await assert.rejects(saveMemory(storage, { title: '账号信息', content: '我的 API key 是 abc123' }), /敏感凭据/)
  const backup = { schemaVersion: 2, memories: [
    { id: 'secret-1', title: '账号', content: 'access token: abc123', category: 'general' }
  ] }
  await assert.rejects(importMemoryBackup(storage, backup), /敏感凭据/)
  assert.equal((await listMemories(storage)).length, 0)
})

test('ranks an exact phrase match above scattered token matches', async () => {
  const storage = fakeStorage()
  const exact = await saveMemory(storage, { title: '盈界 ETF 行情修复', category: 'project', content: '处理行情接口回退。' })
  await saveMemory(storage, { title: 'ETF 项目', category: 'project', content: '其他事项；行情相关的记录分散在这里。' })
  const results = await searchMemories(storage, '盈界 ETF 行情修复', 5)
  assert.equal(results[0].id, exact.id)
})


test('restoring an older backup never overwrites a newer local edit', async () => {
  const storage = fakeStorage()
  await storage.set(STORAGE_KEY, [{
    id: 'same-memory', title: '项目约束', content: '本机较新的内容', category: 'project',
    importance: 5, createdAt: 100, updatedAt: 300
  }])
  const result = await importMemoryBackup(storage, {
    schemaVersion: 2,
    memories: [{
      id: 'same-memory', title: '项目约束', content: '备份中的旧内容', category: 'project',
      importance: 3, createdAt: 100, updatedAt: 200
    }]
  })
  const [saved] = await listMemories(storage)
  assert.equal(result.imported, 0)
  assert.equal(saved.content, '本机较新的内容')
  assert.equal(saved.updatedAt, 300)
})

test('restoring a newer backup updates the matching local memory without changing its id', async () => {
  const storage = fakeStorage()
  await storage.set(STORAGE_KEY, [{
    id: 'local-id', title: '项目约束', content: '旧本机内容', category: 'project',
    importance: 3, createdAt: 100, updatedAt: 200
  }])
  const result = await importMemoryBackup(storage, {
    schemaVersion: 2,
    memories: [{
      id: 'backup-id', title: '项目约束', content: '备份中的较新内容', category: 'project',
      importance: 4, createdAt: 150, updatedAt: 300
    }]
  })
  const [saved] = await listMemories(storage)
  assert.equal(result.imported, 1)
  assert.equal(saved.id, 'local-id')
  assert.equal(saved.content, '备份中的较新内容')
  assert.equal(saved.createdAt, 100)
  assert.equal(saved.updatedAt, 300)
})

test('re-importing an unchanged backup is idempotent', async () => {
  const storage = fakeStorage()
  const backup = {
    schemaVersion: 2,
    memories: [{
      id: 'stable-id', title: '固定偏好', content: '保持原样', category: 'preference',
      importance: 4, createdAt: 100, updatedAt: 200
    }]
  }
  assert.equal((await importMemoryBackup(storage, backup)).imported, 1)
  assert.equal((await importMemoryBackup(storage, backup)).imported, 0)
  assert.equal((await listMemories(storage)).length, 1)
})

test('direct query matches outrank broad synonym-only matches', async () => {
  const storage = fakeStorage()
  const related = await saveMemory(storage, {
    title: '安卓手机插件',
    category: 'project',
    content: '安卓移动端扩展的安装说明。',
    importance: 5
  })
  const direct = await saveMemory(storage, {
    title: 'Android 扩展开发',
    category: 'project',
    content: 'Android 扩展支持跨设备长期记忆。',
    importance: 1
  })
  const results = await searchMemories(storage, 'Android 扩展', 5)
  assert.equal(results[0].id, direct.id)
  assert.ok(results.some((item) => item.id === related.id), 'synonym expansion should still find related memories')
})


test('serializes concurrent memory writes without losing records', async () => {
  const storage = fakeStorage()
  const saved = await Promise.all(Array.from({ length: 25 }, (_, index) =>
    saveMemory(storage, { title: `并发记忆 ${index}`, content: `独立内容 ${index}` })
  ))
  const all = await listMemories(storage)
  assert.equal(saved.length, 25)
  assert.equal(all.length, 25)
  assert.equal(new Set(all.map((item) => item.id)).size, 25)
  for (let index = 0; index < 25; index++) {
    assert.ok(all.some((item) => item.title === `并发记忆 ${index}`))
  }
})
