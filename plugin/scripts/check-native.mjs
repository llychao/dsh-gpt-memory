// Run from plugin/ with the DSH-Go SDK checkout path as the first argument.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { apply } from '../lib/index.js'
import { selectProject } from '../lib/projects.js'

const { createTestHost } = await import(pathToFileURL(resolve(process.argv[2], 'sdk/plugin-kit/lib/testing.js')))
const tools = {}
const host = createTestHost({ services: { tools: { register(t) { tools[t.name] = t } } } })
const scope = { sessionId: 'mobile-a' }
const view = async () => (await host.view('memories', scope)).view.children
async function tap(label) {
  const item = (await view()).flatMap(c => c.items || []).find(r => r.title === label || r.trailing === label)
  assert.ok(item, 'missing action: ' + label)
  const result = await host.invoke('memories', { surface: 'panel', scope, userGesture: true,
    action: item.action.id, value: item.action.args })
  assert.deepEqual(result.issues, [])
}
try {
  apply(host.ctx)
  const count = async () => (await tools.memory_list.execute({})).count
  const send = text => host.beforeSend({ text, scope, timeoutMs: 300 })
  assert.match((await send('我叫小雨')).warning, /保存/)
  assert.match((await send('我的名字是什么')).modifiedText, /小雨/)
  for (let i = 0; i < 17; i++) {
    await tools.memory_save.execute({ title: '项目记录' + i, content: '内容' + i + '测'.repeat(1980) })
  }
  assert.equal(await count(), 18)
  await tap('下一页')
  assert.match(JSON.stringify(await view()), /2\/3/)
  await tap('查看')
  assert.equal(await count(), 18)
  await tap('返回记忆列表')
  await tap('查看')
  await tap('确认删除')
  assert.equal(await count(), 17)
  await tap('设置')
  await tap('全局临时聊天')
  assert.equal((await send('我叫小林')).warning, undefined)
  await assert.rejects(count(), /暂停/)
  await tap('全局临时聊天')
  assert.match((await send('我的名字是什么')).modifiedText, /小雨/)
  await tap('历史引用')
  await send('木星计划将在周五启动')
  assert.match((await send('继续木星计划')).modifiedText, /周五/)
  await tap('清空项目历史')
  await tap('确认清空')
  assert.equal((await send('继续')).modifiedText, undefined)
  await selectProject(host.dshGo.storage, '测试项目', '')
  assert.equal(await count(), 0)
  await tap('设置')
  await tap('默认空间')
  assert.equal(await count(), 17)
  assert.deepEqual(host.violations, [])
  console.log('Native interactions passed:', process.argv[2])
} finally { host.dispose() }
