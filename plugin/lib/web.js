import { projects, selectProject, scopeFor } from './projects.js'
import { reviewHistory } from './review.js'
import { controls, configure, clearHistory, listHistory, deleteHistory } from './runtime.js'
import { deleteMemory, importMemoryBackup, listMemories, saveMemory, searchMemories } from './memory.js'

const ROUTE_PREFIX = '/dsh-gpt-memory'
const MAX_BODY = 512 * 1024
const LOCAL_ORIGIN = /^(?:dsh-app:|https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/?$)/i
const LOCAL_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i

function json(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  })
  res.end(JSON.stringify(body))
}

function sourceCheck(req) {
  const headers = (req && req.headers) || {}
  if (String(headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
    return { code: 403, error: 'management_forbidden' }
  }
  const origin = String(headers.origin || '')
  if (origin && !LOCAL_ORIGIN.test(origin)) return { code: 403, error: 'management_forbidden' }
  return null
}

function sourceFence(req) {
  const headers = (req && req.headers) || {}
  const host = String(headers.host || '')
  if (host && !LOCAL_HOST.test(host)) return { code: 403, error: 'management_forbidden' }
  return sourceCheck(req)
}

export function createGuard(ctx) {
  return function guard(req, peer) {
    // DSH 0.2.3+ authenticates the request before the route handler and
    // passes the proof as `peer`. Without that proof, fall back to the
    // host's older check or, on newer hosts, a strict local-origin fence.
    if (peer) return null
    let connection
    try {
      connection = ctx.get('connection')
    } catch {
      connection = undefined
    }
    if (connection && typeof connection.requestRejection === 'function') {
      let rejected
      try {
        rejected = connection.requestRejection(req)
      } catch {
        return { code: 503, error: 'management_unavailable' }
      }
      if (rejected === 401) return { code: 401, error: 'authentication_required' }
      if (rejected === 403) return { code: 403, error: 'management_forbidden' }
      return sourceCheck(req)
    }
    return sourceFence(req)
  }
}

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new RangeError('请求内容过大')
    chunks.push(chunk)
  }
  if (!size) return {}
  const raw = Buffer.concat(chunks).toString('utf8')
  try {
    return JSON.parse(raw)
  } catch {
    throw new TypeError('请求不是有效的 JSON')
  }
}

function requireMethod(req, method) {
  if (req.method !== method) throw Object.assign(new Error('method not allowed'), { status: 405 })
}

/**
 * Create the HTTP handlers without registering them. Keeping this separate
 * makes the routes easy to exercise in unit tests with a fake storage object.
 */
export function createWebHandlers(getStorage, root = getStorage, state) {
  function storage() {
    const value = getStorage()
    if (!value) throw Object.assign(new Error('记忆存储暂不可用'), { status: 503 })
    return value
  }

  return {
    async project(req, res) {
      requireMethod(req, 'POST')
      const { name, active } = await readJson(req)
      json(res, 200, { ok: true, projects: await selectProject(root(), name, active) })
    },
    async review(req, res) {
      requireMethod(req, 'POST')
      await readJson(req)
      const controller = new AbortController()
      res.once?.('close', () => controller.abort())
      const candidates = await reviewHistory(storage(), fetch, controller.signal)
      if (!controller.signal.aborted) json(res, 200, { ok: true, candidates })
    },
    async settings(req, res) {
      requireMethod(req, 'POST')
      const mode = await configure(storage(), await readJson(req))
      json(res, 200, { ok: true, mode })
    },
    async history(req, res) {
      requireMethod(req, 'GET')
      json(res, 200, { ok: true, entries: await listHistory(storage()) })
    },
    async deleteHistoryEntry(req, res) {
      requireMethod(req, 'POST')
      const { id } = await readJson(req)
      json(res, 200, { ok: true, deleted: await deleteHistory(storage(), id) })
    },
    async clearHistory(req, res) {
      requireMethod(req, 'POST')
      await readJson(req)
      await clearHistory(storage())
      json(res, 200, { ok: true })
    },
    async list(req, res) {
      requireMethod(req, 'GET')
      const memories = await listMemories(storage())
      json(res, 200, { ok: true, memories, projects: state, mode: await controls(storage()) })
    },
    async search(req, res) {
      requireMethod(req, 'GET')
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const query = String(url.searchParams.get('q') || '')
      const limit = Math.max(1, Math.min(20, Number(url.searchParams.get('limit')) || 6))
      const memories = await searchMemories(storage(), query, limit, await controls(storage()))
      json(res, 200, { ok: true, memories })
    },
    async save(req, res) {
      requireMethod(req, 'POST')
      const input = await readJson(req)
      const memory = await saveMemory(storage(), input)
      json(res, 200, { ok: true, memory })
    },
    async remove(req, res) {
      requireMethod(req, 'POST')
      const input = await readJson(req)
      const deleted = await deleteMemory(storage(), input.id)
      json(res, 200, { ok: true, deleted })
    },
    async exportBackup(req, res) {
      requireMethod(req, 'GET')
      const memories = await listMemories(storage())
      json(res, 200, {
        ok: true,
        backup: { schemaVersion: 2, exportedAt: new Date().toISOString(), memories }
      })
    },
    async importBackup(req, res) {
      requireMethod(req, 'POST')
      const input = await readJson(req)
      const result = await importMemoryBackup(storage(), input.json ?? input.backup ?? input)
      json(res, 200, { ok: true, ...result })
    }
  }
}

/**
 * Register same-origin management endpoints for the Web settings page.
 * `webServer` is deliberately injected optionally so non-Web profiles keep
 * working and simply do not expose these routes.
 */
export function registerWebRoutes(ctx, getStorage) {
  const guard = createGuard(ctx)
  const routes = [
    ['/project', 'project'],
    ['/review', 'review'],
    ['/settings', 'settings'],
    ['/history', 'history'],
    ['/history/delete', 'deleteHistoryEntry'],
    ['/history/clear', 'clearHistory'],
    ['/memories', 'list'],
    ['/search', 'search'],
    ['/save', 'save'],
    ['/delete', 'remove'],
    ['/export', 'exportBackup'],
    ['/import', 'importBackup']
  ]
  const register = (webCtx, suffix, handler) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE_PREFIX + suffix,
      handler: async (req, res, peer) => {
        const rejected = guard(req, peer)
        if (rejected) {
          json(res, rejected.code, { ok: false, error: rejected.error })
          return
        }
        try {
          const root = getStorage()
          const state = await projects(root)
          const expected = req.headers['x-memory-project']
          if (handler !== 'list' && (expected || '') !== encodeURIComponent(state.active)) {
            return json(res, 409, { ok: false, error: '当前项目已改变，请刷新页面' })
          }
          const scoped = scopeFor(root, state.active)
          const handlers = createWebHandlers(() => scoped, getStorage, state)
          await handlers[handler](req, res)
        } catch (error) {
          if (res.destroyed) return
          const status = Number(error && error.status) || (error instanceof TypeError || error instanceof RangeError ? 400 : 500)
          json(res, status, { ok: false, error: String((error && error.message) || error) })
        }
      }
    }))
  }
  if (typeof ctx.inject === 'function') {
    for (const [suffix, handler] of routes) {
      ctx.inject(['webServer'], (webCtx) => register(webCtx, suffix, handler))
    }
  }
}
