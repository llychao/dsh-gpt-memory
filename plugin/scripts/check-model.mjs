// Requires an Ollama server on loopback with qwen2.5:3b.
import assert from 'node:assert/strict'
import { configure, processDraft } from '../lib/runtime.js'
import { reviewHistory } from '../lib/review.js'
import { listMemories, saveMemory } from '../lib/memory.js'

const db = new Map()
await configure(db, { history: true })
for (const text of [
  '长期工作偏好：提交代码前先跑单元测试。',
  '星河版本计划周二发布。',
  '发布计划有变，星河版本改为周五发布，待办是检查手机界面。',
  '不要记录我的秘密代号蓝猫'
]) await processDraft(db, text)
const candidates = await reviewHistory(db)
console.log(candidates)
assert.equal((await listMemories(db)).length, 0)
assert.doesNotMatch(JSON.stringify(candidates), /蓝猫/)
assert.ok(candidates.some(m => m.category === 'profile' && m.content.includes('测试')))
assert.doesNotMatch(JSON.stringify(candidates.filter(m => m.category === 'profile')), /周二/)
const recap = candidates.find(m => m.category === 'recap')
assert.match(recap.content, /周五|星期五/)
await saveMemory(db, recap)
assert.match(await processDraft(db, '继续'), /近期进度与待办/)
