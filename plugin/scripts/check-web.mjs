// MOBILE_DEPS points to a directory with React 18, ReactDOM 18 and Playwright installed.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'
const require = createRequire(resolve(process.env.MOBILE_DEPS || '.', 'package.json'))
const { chromium } = require('playwright')
const home = await mkdtemp(join(tmpdir(), 'dsh-mobile-'))
process.env.DSH_HOME = home
const routes = new Map()
const server = createServer((req, res) => {
  const handler = routes.get(req.url)
  if (handler) return handler(req, res)
  res.setHeader('content-type', 'text/html')
  res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>')
})
let step
function start() {
  routes.clear()
  apply({ tools: { register() {} }, on(n, f) { if (n === 'agent/pre-step') step = f },
    inject([name], fn) {
      if (name === 'webServer') fn({ effect: f => f(), webServer: { register: r => routes.set(r.path, r.handler) } })
    } })
}
const send = async text => (await step({}, async () => ({ kind: 'enter', messages: [
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }
] }))).messages[0].content[1]?.text || ''
start()
await new Promise(r => server.listen(0, '127.0.0.1', r))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (!r.ok()) errors.push(r.url() + ' ' + r.status()) })
  page.on('dialog', d => d.accept())
  await page.goto('http://127.0.0.1:' + server.address().port)
  for (const dep of ['react', 'react-dom']) {
    await page.addScriptTag({ path: join(require.resolve(dep + '/package.json'), '..', 'umd', dep + '.development.js') })
  }
  await page.evaluate(() => { window.__ModuleLoader__ = { load: d => { window.plugin = d } } })
  await page.addScriptTag({ path: 'lib/client.js' })
  await page.evaluate(() => {
    window.root = ReactDOM.createRoot(document.querySelector('#root'))
    window.components = {}
    plugin.factory(() => React).apply({ get: () => ({ inject: (n, f) => f(), register: (o, f) => { components[o.name] = f } }) })
  })
  const exact = text => page.getByText(text, { exact: true }).last()
  const tap = text => exact(text).tap()
  const idle = async () => page.waitForFunction(() => !document.querySelector('input[type="checkbox"]:disabled'))
  const check = async () => {
    const overflow = await page.evaluate(() => [...document.querySelectorAll('button,input,textarea,select,article,section,.dsh-memory')]
      .filter(e => e.offsetWidth && (e.getBoundingClientRect().right > innerWidth + 1 ||
        e.getBoundingClientRect().left < -1 || (innerWidth <= 430 && e.tagName === 'BUTTON' && e.offsetHeight < 44)))
      .map(e => e.tagName + ':' + e.textContent.slice(0, 10)))
    assert.deepEqual(overflow, [])
    assert.deepEqual(errors, [])
  }
  for (const name of (process.env.QUICK ? ['main'] : ['main', 'settings.section'])) {
    for (const width of (process.env.QUICK ? [360] : [320, 360, 390, 430, 768])) {
      await page.setViewportSize({ width, height: 750 })
      await page.evaluate(n => root.render(React.createElement(components[n], { key: Math.random() })), name)
      await exact('记忆设置').waitFor()
      await tap('＋ 新增记忆')
      const title = '手机' + 'x'.repeat(90)
      await page.getByPlaceholder(/简短标题/).fill(title)
      await page.locator('textarea').fill('https://example.test/' + 'a'.repeat(750))
      await check()
      await tap('保存记忆')
      await exact(title).waitFor()
      await check()
      await tap('编辑')
      await page.locator('textarea').fill('修改验证')
      await tap('保存记忆')
      await exact('修改验证').waitFor()
      await tap('删除')
      await check()
      await tap('确认删除')
      await exact(title).waitFor({ state: 'detached' })
      console.log(name, width, 'CRUD passed')
    }
  }
  await page.setViewportSize({ width: 360, height: 750 })
  await tap('当前项目 · 默认空间')
  await page.getByPlaceholder('新项目名称').fill('银河')
  await tap('创建并切换')
  await exact('当前项目 · 银河').waitFor()
  await tap('记忆设置')
  await page.locator('input[type=checkbox]').nth(2).tap()
  await idle()
  await send('我叫小雨')
  await send('银河项目的发版日期是周五，下一步要验证手机界面。')
  await tap('查看插件历史')
  await exact('删除此条').waitFor()
  await check()
  if (process.env.LIVE_AI) {
    await tap('整理近期输入')
    await tap('取消整理')
    await exact('已取消整理').waitFor()
    await tap('整理近期输入')
    await exact('核对并编辑').waitFor({ timeout: 185000 })
    await tap('核对并编辑')
    const summary = await page.locator('textarea').inputValue()
    assert.match(summary, /周五|星期五/)
    await tap('保存记忆')
    await exact('记忆已保存').waitFor()
    assert.match(await send('继续'), /近期进度与待办/)
    console.log('Live model recap saved and recalled:', summary)
  }
  await page.getByLabel('切换项目').selectOption('')
  await exact('当前项目 · 默认空间').waitFor()
  assert.doesNotMatch(await send('我的名字是什么'), /小雨/)
  await page.getByLabel('切换项目').selectOption('银河')
  await exact('当前项目 · 银河').waitFor()
  start()
  assert.match(await send('我的名字是什么'), /小雨/)
  await check()
  console.log('Project switching, history and restart passed')
} finally {
  await browser.close()
  server.close()
  await rm(home, { recursive: true, force: true })
}
