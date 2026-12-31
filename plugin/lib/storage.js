import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * Minimal key/value storage for DSH Web hosts that do not provide the
 * dsh-go storage service. Data stays on the local machine, one JSON file.
 */
export function createFileStorage(options = {}) {
  const dshHome = options.dshHome || process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const profile = options.profile || process.env.DSH_PROFILE || ''
  const directory = path.join(dshHome, ...(profile ? ['profiles', profile] : []), 'dsh-gpt-memory')
  const file = path.join(directory, 'memories.json')
  let cache = null
  let loading = null

  async function load() {
    if (cache) return cache
    if (!loading) {
      loading = (async () => {
        try {
          const parsed = JSON.parse(await readFile(file, 'utf8'))
          cache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
        } catch (error) {
          if (error && error.code !== 'ENOENT') throw error
          cache = {}
        }
        return cache
      })().finally(() => { loading = null })
    }
    return loading
  }

  return {
    async get(key) {
      const data = await load()
      return Object.prototype.hasOwnProperty.call(data, key) ? structuredClone(data[key]) : undefined
    },
    async set(key, value) {
      const data = await load()
      data[key] = structuredClone(value)
      await mkdir(directory, { recursive: true, mode: 0o700 })
      const temp = file + '.' + process.pid + '.' + Date.now() + '.tmp'
      await writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 })
      await rename(temp, file)
    }
  }
}

// DSH-Go limits a KV value to 64 KiB. Keep legacy arrays readable and
// publish a new chunk manifest only after every part has been persisted.
export function nativeStore(kv) {
  const pending = new Map()
  const checked = new Set()
  function serial(key, operation) {
    const next = (pending.get(key) || Promise.resolve()).catch(() => {}).then(operation)
    pending.set(key, next)
    return next.finally(() => {
      if (pending.get(key) === next) pending.delete(key)
    })
  }
  const partsOf = (key, value) => {
    if (value?.format !== 'array.v1') return []
    if (!Array.isArray(value.parts) || !value.parts.length ||
      value.parts.some(k => typeof k !== 'string' || !k.startsWith(key + '.part.'))) {
      throw new Error('记忆分块索引损坏')
    }
    return value.parts
  }
  async function cleanup(keys) {
    await Promise.allSettled(keys.map(async k => kv.delete(k)))
  }
  return {
    get: key => serial(key, async () => {
      const value = await kv.get(key)
      const parts = partsOf(key, value)
      if (!parts.length) return value
      const rows = await Promise.all(parts.map(k => kv.get(k)))
      if (rows.some(chunk => !Array.isArray(chunk))) throw new Error('缺少记忆分块')
      return rows.flat()
    }),
    set: (key, value) => serial(key, async () => {
      if (!Array.isArray(value)) return kv.set(key, value)
      const old = partsOf(key, await kv.get(key))
      // A host crash can leave staged or superseded parts outside the manifest.
      if (kv.list && !checked.has(key)) {
        const keys = await kv.list(key + '.part.')
        await cleanup(keys.filter(k => !old.includes(k)))
        checked.add(key)
      }
      const chunks = [[]]
      let bytes = 2
      for (const row of value) {
        const size = Buffer.byteLength(JSON.stringify(row)) + 1
        if (bytes + size > 64000 && chunks.at(-1).length) {
          chunks.push([])
          bytes = 2
        }
        chunks.at(-1).push(row)
        bytes += size
      }
      const parts = []
      try {
        if (chunks.length > 1) {
          for (const chunk of chunks) {
            const id = key + '.part.' + randomUUID()
            await kv.set(id, chunk)
            parts.push(id)
          }
        }
        await kv.set(key, parts.length ? { format: 'array.v1', parts } : value)
      } catch (error) {
        await cleanup(parts)
        throw error
      }
      await cleanup(old)
    })
  }
}
