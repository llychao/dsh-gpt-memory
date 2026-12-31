import { currentScope, projects, scopeFor, selectProject } from './projects.js'
import { controls, configure, clearHistory, processDraft } from './runtime.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { deleteMemory, importMemoryBackup, listMemories, saveMemory, searchMemories } from './memory.js'
import { createFileStorage, nativeStore } from './storage.js'
import { registerWebRoutes } from './web.js'

export const name = 'dsh-gpt-memory'
export const inject = ['tools']
const plain = (value) => [{ type: 'text', text: value }]

function registerTools(ctx, root) {
  const register = spec => ctx.tools.register(defineTool({
    ...spec,
    execute: async (...args) => {
      const storage = await currentScope(root)
      const mode = await controls(storage)
      if (mode.temporary || !mode.saved) throw new Error('当前已暂停长期记忆工具')
      return spec.execute(args[0], storage)
    }
  }))
  register({
    name: 'memory_save', host: 'independent',
    description: 'Save or update a durable, useful user preference, stable fact, or ongoing constraint in local long-term memory. Use when the user explicitly asks you to remember something, or when a clearly stable preference should help future conversations. Never save passwords, authentication codes, private keys, payment credentials, or other secrets. Pass id to update an existing memory.',
    parameters: {
      id: { type: 'string', description: 'Existing memory id to update; omit to create.' },
      category: { type: 'string', description: 'Short category such as preference, project, or workflow.' },
      title: { type: 'string', required: true, description: 'Short memory title.' },
      content: { type: 'string', required: true, description: 'The durable fact or preference to remember.' },
      importance: { type: 'integer', description: 'Importance from 1 to 5; default 3.' }
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        id: { type: 'string', required: true }, title: { type: 'string', required: true },
        category: { type: 'string', required: true }, updated: { type: 'boolean', required: true }, saved: { type: 'boolean', required: true }
      } },
      render: (_args, value) => plain((value.updated ? '已更新长期记忆：' : '已保存长期记忆：') + value.title)
    },
    execute: async (args, storage) => {
      const item = await saveMemory(storage, args)
      return { id: item.id, title: item.title, category: item.category, saved: true, updated: item.updated }
    }
  })
  register({
    name: 'memory_search', host: 'independent',
    description: 'Search local long-term memories relevant to the current user request. Use before answering when past preferences, project decisions, or constraints may matter. For a request to forget something, search first and show the exact matching memory; do not delete until the user confirms.',
    parameters: {
      query: { type: 'string', required: true, description: 'Natural-language query; Chinese and mixed Chinese/English are supported.' },
      limit: { type: 'integer', description: 'Maximum matches, 1 to 20; default 6.' }
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        count: { type: 'integer', required: true },
        memories: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
          id: { type: 'string', required: true }, title: { type: 'string', required: true },
          category: { type: 'string', required: true }, content: { type: 'string', required: true },
          importance: { type: 'integer', required: true }
        } } }
      } },
      render: (_args, value) => plain(value.memories.map((m) => '- ' + m.title + '：' + m.content).join('\n') || '没有找到相关记忆。')
    },
    execute: async (args, storage) => {
      const memories = await searchMemories(storage, args.query, Math.max(1, Math.min(20, Number(args.limit) || 6)), await controls(storage))
      return { count: memories.length, memories: memories.map(({ id, title, category, content, importance }) => ({ id, title, category, content, importance })) }
    }
  })
  register({
    name: 'memory_forget_candidates', host: 'independent',
    description: 'Find candidate memories for a user request to forget or remove information. This tool is read-only and NEVER deletes anything. Show the exact candidates to the user and ask for clear confirmation before calling memory_delete with the chosen exact id. If multiple candidates match, ask which one.',
    parameters: {
      query: { type: 'string', required: true, description: 'The subject or information the user wants forgotten.' }
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        count: { type: 'integer', required: true },
        candidates: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
          id: { type: 'string', required: true }, title: { type: 'string', required: true },
          category: { type: 'string', required: true }, content: { type: 'string', required: true }
        } } }
      } },
      render: (_args, value) => plain(value.candidates.map((m) => '[' + m.id + '] ' + m.title + '：' + m.content).join('\n') || '没有找到匹配的记忆；未执行删除。')
    },
    execute: async (args, storage) => {
      const candidates = await searchMemories(storage, args.query, 20)
      return { count: candidates.length, candidates: candidates.map(({ id, title, category, content }) => ({ id, title, category, content })) }
    }
  })
  register({
    name: 'memory_list', host: 'independent',
    description: 'List saved long-term memories and their ids so they can be reviewed, updated, or deleted. Use offset and limit to page through all records; count is the total number of saved memories.',
    parameters: {
      offset: { type: 'integer', description: 'Zero-based starting position; default 0.' },
      limit: { type: 'integer', description: 'Page size from 1 to 100; default 100.' }
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        count: { type: 'integer', required: true },
        offset: { type: 'integer', required: true },
        limit: { type: 'integer', required: true },
        hasMore: { type: 'boolean', required: true },
        nextOffset: { type: 'integer', required: true },
        memories: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
          id: { type: 'string', required: true }, title: { type: 'string', required: true },
          category: { type: 'string', required: true }, content: { type: 'string', required: true }
        } } }
      } },
      render: (_args, value) => plain('共 ' + value.count + ' 条长期记忆；本页 ' + value.memories.length + ' 条（从第 ' + (value.offset + 1) + ' 条开始）。' + (value.hasMore ? '下一页 offset=' + value.nextOffset + '。' : '已到最后一页。') + '\\n' + value.memories.map((m) => '[' + m.id + '] ' + m.title + '：' + m.content).join('\\n'))
    },
    execute: async (args = {}, storage) => {
      const all = await listMemories(storage)
      const offset = Math.max(0, Math.min(all.length, Math.floor(Number(args.offset) || 0)))
      const limit = Math.max(1, Math.min(100, Math.floor(Number(args.limit) || 100)))
      const memories = all.slice(offset, offset + limit).map(({ id, title, category, content }) => ({ id, title, category, content }))
      const nextOffset = offset + memories.length
      return { count: all.length, offset, limit, hasMore: nextOffset < all.length, nextOffset, memories }
    }
  })
  register({
    name: 'memory_export', host: 'independent',
    description: 'Export all local long-term memories as a JSON backup for the user to copy and store securely. This is read-only and does not upload data anywhere. Never include secrets; memories are already filtered at capture time, but review the export before sharing.',
    parameters: {},
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        count: { type: 'integer', required: true },
        exportedAt: { type: 'string', required: true },
        json: { type: 'string', required: true }
      } },
      render: (_args, value) => plain('已生成本地记忆备份（' + value.count + ' 条）。请复制并妥善保存以下 JSON：\n' + value.json)
    },
    execute: async (_, storage) => {
      const memories = await listMemories(storage)
      return { count: memories.length, exportedAt: new Date().toISOString(), json: JSON.stringify({ schemaVersion: 2, memories }, null, 2) }
    }
  })
  register({
    name: 'memory_import', host: 'independent',
    description: 'Restore a user-provided JSON backup created by memory_export. Validate the entire backup before writing; merge records without deleting unrelated local memories. Only import when the user explicitly asks to restore this backup. Never request or import secrets.',
    parameters: {
      json: { type: 'string', required: true, description: 'The complete JSON backup exported by memory_export.' }
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        imported: { type: 'integer', required: true },
        total: { type: 'integer', required: true }
      } },
      render: (_args, value) => plain('备份已合并：导入 ' + value.imported + ' 条，当前共 ' + value.total + ' 条；原有其他记忆未删除。')
    },
    execute: async (args, storage) => importMemoryBackup(storage, args.json)
  })
  register({
    name: 'memory_delete', host: 'independent',
    description: 'Delete a saved long-term memory by its exact id. Use only after the user clearly confirms deletion of the specific memory shown by memory_search or memory_list. For vague forget requests, ask which match they mean; never delete all memories unless explicitly requested.',
    parameters: { id: { type: 'string', required: true, description: 'Exact memory id from memory_list or memory_search.' } },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        id: { type: 'string', required: true }, deleted: { type: 'boolean', required: true }
      } },
      render: (_args, value) => plain(value.deleted ? '已删除记忆。' : '未找到该记忆。')
    },
    execute: async (args, storage) => ({ id: String(args.id || ''), deleted: await deleteMemory(storage, args.id) })
  })
}

const labels = { temporary: '全局临时聊天', saved: '长期记忆', history: '历史引用', semantic: '本机向量检索' }
const clip = (text, n) => [...text].length > n ? [...text].slice(0, n).join('') + '…' : text
const row = (title, trailing, id, args = {}, subtitle) => ({
  title, trailing, icon: 'bookmark', action: { id, args }, ...(subtitle ? { subtitle } : {})
})
const list = items => ({ type: 'list', items })
const note = text => ({ type: 'text', text })

export function panelView(items, mode, state, nav = {}) {
  const active = state.active
  const children = [note('项目 · ' + (active || '默认空间'))]
  const back = row('返回记忆列表', '返回', 'navigate', { active, page: nav.page || 0 })
  const detail = items.find(m => m.id === nav.detail)
  if (detail) {
    children.push(list([back]), note(detail.title), note(detail.content),
      list([row('删除这条记忆', '确认删除', 'delete', { active, id: detail.id })]))
  } else if (nav.settings) {
    children.push(list([back]), note('设置影响所有会话'),
      list(Object.entries(labels).map(([id, title]) => row(title, mode[id] ? '已开启' : '已关闭', id))),
      note('在 Web 管理页创建项目。切换前请结束当前对话。'))
    const alternatives = state.names.filter(n => n !== active)
    if (alternatives.length) children.push(list(alternatives.map(name =>
      row(clip(name || '默认空间', 16), '切换', 'switchProject', { name, active }))))
    children.push(list([nav.confirmClear
      ? row('不可恢复', '确认清空', 'clearHistory', { active })
      : row('清空项目历史', '清空', 'navigate', { active, settings: true, confirmClear: true })]))
  } else {
    const pages = Math.max(1, Math.ceil(items.length / 8))
    const page = Math.min(pages - 1, Math.max(0, Number(nav.page) || 0))
    children.push(list([row(mode.temporary ? '临时聊天中' : '项目与记忆设置', '设置', 'navigate', { settings: true, active, page })]),
      note(items.length + ' 条记忆 · ' + (page + 1) + '/' + pages))
    const rows = items.slice(page * 8, page * 8 + 8).map(m => row(clip(m.title, 18), '查看', 'navigate',
      { active, detail: m.id, page }, clip(m.content.replace(/\s+/g, ' '), 46)))
    if (rows.length) children.push(list(rows))
    else children.push(note('暂无记忆，可以告诉 AI “记住……”'))
    const pager = []
    if (page > 0) pager.push(row('上一页', '‹', 'navigate', { active, page: page - 1 }))
    if (page + 1 < pages) pager.push(row('下一页', '›', 'navigate', { active, page: page + 1 }))
    if (pager.length) children.push(list(pager))
  }
  return { type: 'stack', children }
}

export function apply(ctx) {
  // dsh-go provides a host storage service. On a plain DSH Web host that
  // service is absent, so fall back to a local JSON file with the same
  // get/set contract. The proxy keeps one mutation queue while the page and
  // tools read the live backend.
  const fallback = createFileStorage()
  let nativeStorage = null
  const storage = {
    get: (key) => (nativeStorage || fallback).get(key),
    set: (key, value) => (nativeStorage || fallback).set(key, value)
  }
  registerTools(ctx, storage)
  registerWebRoutes(ctx, () => storage)

  async function contextFor(text, signal) {
    try {
      const context = await processDraft(await currentScope(storage), text, signal, Boolean(nativeStorage))
      return signal?.aborted ? '' : context
    } catch { return '' }
  }

  ctx.on?.('agent/pre-step', async ({ signal }, next) => {
    const decision = await next()
    if (nativeStorage || decision.kind !== 'enter' || signal?.aborted) return decision
    const messages = []
    for (const message of decision.messages) {
      const text = message.source?.kind === 'user' && message.role === 'user'
        ? message.content.filter(block => block.type === 'text').map(block => block.text).join('\n') : ''
      const context = text && await contextFor(text, signal)
      messages.push(context ? { ...message, content: [...message.content, { type: 'text', text: context }] } : message)
    }
    return { ...decision, messages }
  })

  ctx.inject(['dshGo'], (nativeCtx) => {
    nativeStorage = nativeStore(nativeCtx.dshGo.storage)
    nativeCtx.dshGo.onBeforeSend(async ({ text }, { signal } = {}) => {
      const context = await contextFor(text, signal)
      if (context?.warning) return { allow: true, warning: context.warning }
      return context ? { allow: true, modifiedText: text + '\n\n' + context } : { allow: true }
    })
    const navigation = new Map()
    const slot = scope => scope?.sessionId || 'main'
    function navigate(scope, nav) {
      if (navigation.size >= 100) navigation.delete(navigation.keys().next().value)
      navigation.set(slot(scope), nav)
      nativeCtx.dshGo.refresh('memories', scope)
    }
    nativeCtx.dshGo.panel('memories', {
      view: async scope => {
        const state = await projects(storage)
        const nav = navigation.get(slot(scope))
        return panelView(await listMemories(scopeFor(storage, state.active)), await controls(storage), state,
          nav?.active === state.active ? nav : {})
      },
      actions: {
        navigate: async (scope, event) => { navigate(scope, event.value) },
        switchProject: async (scope, event) => {
          const { name, active } = event.value
          await selectProject(storage, name, active)
          nativeCtx.dshGo.refresh('memories', scope)
          return { toast: '已切换至' + (name || '默认空间') }
        },
        ...Object.fromEntries(Object.keys(labels).map(key => [key, async scope => {
          const mode = await configure(storage, { [key]: !(await controls(storage))[key] })
          nativeCtx.dshGo.refresh('memories', scope)
          return { toast: labels[key] + (mode[key] ? '已开启' : '已关闭') }
        }])),
        clearHistory: async (scope, event) => {
          const { active } = await projects(storage)
          if (event.value.active !== active || !navigation.get(slot(scope))?.confirmClear) return { toast: '请重新确认' }
          await clearHistory(scopeFor(storage, active))
          navigate(scope, { active, settings: true })
          return { toast: '已清空插件历史' }
        },
        delete: async (scope, event) => {
          const { active } = await projects(storage)
          const nav = navigation.get(slot(scope))
          if (active !== event.value.active || nav?.detail !== event.value.id) return { toast: '请重新打开详情' }
          const deleted = await deleteMemory(scopeFor(storage, active), event.value.id)
          navigate(scope, { active, page: nav.page })
          return { toast: deleted ? '已删除' : '未找到该记忆' }
        }
      }
    })
  })
}
