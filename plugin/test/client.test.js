import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('Web client registers the sidebar entry, main panel and settings page', async () => {
  let descriptor = null
  const context = {
    window: { __ModuleLoader__: { load(value) { descriptor = value } } },
    document: {},
  }
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  // Execute in a small VM so the browser module loader call is captured.
  const { runInNewContext } = await import('node:vm')
  runInNewContext(code, { window: context.window, document: context.document })
  assert.equal(descriptor.id, 'dsh-gpt-memory')
  const React = { createElement: (...args) => args }
  const mod = descriptor.factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected module ' + name)
  })
  assert.equal(typeof mod.apply, 'function')
  const registrations = []
  const slots = {
    inject(_name, fn) { fn() },
    register(options, component) { registrations.push({ options, component }) }
  }
  mod.apply({ get: (name) => name === 'slots' ? slots : undefined })
  const sidebar = registrations.find(({ options }) => options.name === 'sidebar.panellist')
  const main = registrations.find(({ options }) => options.name === 'main')
  const settings = registrations.find(({ options }) => options.name === 'settings.section')
  assert.equal(sidebar?.options.id, 'dsh-gpt-memory')
  assert.equal(sidebar?.options.label(), 'dsh-gpt-memory')
  assert.equal(typeof sidebar?.component, 'function')
  assert.equal(main?.options.key, 'dsh-gpt-memory')
  assert.equal(settings?.options.id, 'dsh-gpt-memory')
})
