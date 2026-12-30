import { controls, configure, clearHistory, processDraft } from './runtime.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { deleteMemory, importMemoryBackup, listMemories, saveMemory, searchMemories } from './memory.js'
import { createFileStorage } from './storage.js'
import { registerWebRoutes } from './web.js'

export const name = 'dsh-gpt-memory'
export const inject = ['tools']
const plain = (value) => [{ type: 'text', text: value }]

function registerTools(ctx, storage) {
  const register = spec => ctx.tools.register(defineTool({
    ...spec,
    execute: async (...args) => {
      const mode = await controls(storage)
      if (mode.temporary || !mode.saved) throw new Error('当前已暂停长期记忆工具')
      return spec.execute(...args)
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
    execute: async (args) => {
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
    execute: async (args) => {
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
    execute: async (args) => {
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
    execute: async (args = {}) => {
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
    execute: async () => {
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
    execute: async (args) => importMemoryBackup(storage, args.json)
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
    execute: async (args) => ({ id: String(args.id || ''), deleted: await deleteMemory(storage, args.id) })
  })
}

const labels = { temporary: '全局临时聊天', saved: '长期记忆', history: '历史引用（记录新输入）', semantic: '本机 Ollama 向量检索' }
function panelView(items, mode) {
  const rows = items.slice(0, 100).map((item) => ({
    title: item.title,
    subtitle: item.category + ' · ' + new Date(item.updatedAt).toLocaleDateString('zh-CN') + ' · ' + item.content,
    trailing: '删除',
    icon: 'bookmark',
    action: { id: 'delete', args: { id: item.id } }
  }))
  return {
    type: 'stack',
    children: [
      { type: 'list', items: Object.entries(labels).map(([id, title]) => ({
        title, trailing: mode[id] ? '已开启' : '已关闭', icon: 'bookmark', action: { id }
      })) },
      { type: 'list', items: [{ title: '清空插件历史（不可恢复）', trailing: '清空', icon: 'bookmark', action: { id: 'clearHistory' } }] },
      { type: 'text', text: '已保存 ' + items.length + ' 条记忆。对话发送前会自动检索相关内容。', tone: 'muted' },
      ...(rows.length ? [{ type: 'list', items: rows }] : [{ type: 'callout', text: '还没有记忆。你可以告诉 AI“记住……”或让 AI 保存长期偏好。' }]),
      { type: 'text', text: '此面板最多显示 100 条记忆；可通过 memory_search 检索全部记忆，通过 memory_save 携带现有 ID 更新。', tone: 'muted' }
    ]
  }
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
      const context = await processDraft(storage, text, signal, Boolean(nativeStorage))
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
    nativeStorage = nativeCtx.dshGo.storage
    nativeCtx.dshGo.onBeforeSend(async ({ text }, { signal } = {}) => {
      const context = await contextFor(text, signal)
      if (context?.warning) return { allow: true, warning: context.warning }
      return context ? { allow: true, modifiedText: text + '\n\n' + context } : { allow: true }
    })
    nativeCtx.dshGo.panel('memories', {
      view: async () => panelView(await listMemories(storage), await controls(storage)),
      actions: {
        ...Object.fromEntries(Object.keys(labels).map(key => [key, async scope => {
          const mode = await configure(storage, { [key]: !(await controls(storage))[key] })
          nativeCtx.dshGo.refresh('memories', scope)
          return { toast: labels[key] + (mode[key] ? '已开启' : '已关闭') }
        }])),
        clearHistory: async () => {
          await clearHistory(storage)
          return { toast: '已清空插件历史' }
        },
        delete: async (scope, event) => {
          const deleted = await deleteMemory(storage, event?.value?.id)
          nativeCtx.dshGo.refresh('memories', scope)
          return { toast: deleted ? '已删除' : '未找到该记忆' }
        }
      }
    })
  })
}
