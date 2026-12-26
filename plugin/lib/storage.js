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
