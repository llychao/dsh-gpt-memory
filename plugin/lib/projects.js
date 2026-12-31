import { createHash } from 'node:crypto'
import { withStorageMutation } from './memory.js'

const key = 'projects.v1'
const scopes = new WeakMap()

export async function projects(root) {
  return await root.get(key) ?? { active: '', names: [''] }
}

export function selectProject(root, name, expected) {
  if (typeof name !== 'string' || name !== name.trim() || !/^[\p{L}\p{N}_. -]{0,48}$/u.test(name)) {
    throw new TypeError('项目名限 48 位字母、汉字、数字、空格或 ._-')
  }
  return withStorageMutation(root, async () => {
    const { names, active } = await projects(root)
    if (expected !== active) throw new TypeError('项目已切换，请刷新页面')
    const next = { active: name, names: [...new Set([...names, name])] }
    if (next.names.length > 51) throw new RangeError('最多 50 个项目')
    await root.set(key, next)
    return next
  })
}

// Resolve once per operation so a switch cannot split a read-modify-write.
export function scopeFor(root, name) {
  if (!name) return root
  if (!scopes.has(root)) scopes.set(root, new Map())
  const cache = scopes.get(root)
  if (!cache.has(name)) {
    const prefix = 'p.' + createHash('sha256').update(name).digest('hex').slice(0, 32) + '.'
    const slot = k => k === 'controls.v1' ? k : prefix + k
    cache.set(name, { get: k => root.get(slot(k)), set: (k, v) => root.set(slot(k), v) })
  }
  return cache.get(name)
}

export async function currentScope(root) {
  return scopeFor(root, (await projects(root)).active)
}
