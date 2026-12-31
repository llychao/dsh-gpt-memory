import { similarities } from './semantic.js'
import { randomUUID } from 'node:crypto'

export const STORAGE_KEY = 'memories.v2'
export const LEGACY_STORAGE_KEY = 'memories.v1'
export const MAX_MEMORIES = 500

// Serialize read-modify-write operations per storage instance. Host tools and
// before-send hooks may run concurrently; without this queue, overlapping
// writes can silently overwrite one another.
const mutationQueues = new WeakMap()

export function withStorageMutation(storage, operation) {
  const previous = mutationQueues.get(storage) || Promise.resolve()
  const current = previous.catch(() => {}).then(operation)
  mutationQueues.set(storage, current)
  return current.finally(() => {
    if (mutationQueues.get(storage) === current) mutationQueues.delete(storage)
  })
}
const MAX_TITLE = 100
const MAX_CONTENT = 2000
const clean = (v, n) => typeof v === 'string' ? [...v.trim()].slice(0, n).join('') : ''

function tokensOf(query) {
  const matches = String(query || '').toLocaleLowerCase().match(/\p{Script=Han}+|[a-z0-9_]+/gu) || []
  const terms = new Set()
  for (const token of matches) {
    if (!/^\p{Script=Han}/u.test(token)) { terms.add(token); continue }
    const chars = [...token]
    if (chars.length <= 2) terms.add(token)
    else {
      if (chars.length <= 6) terms.add(token)
      for (let i = 0; i + 1 < chars.length; i++) terms.add(chars.slice(i, i + 2).join(''))
    }
  }
  return [...terms]
}

function synonymTerms(terms) {
  const groups = [
    ['简洁', '简短', '精炼', '直奔主题', '少说废话', 'concise', 'brief'],
    ['职业', '工作', '从事', 'profession', 'occupation'],
    ['称呼', '名字', '叫我', 'name'],
    ['居住', '住在', '定居', '城市', 'live'],
    ['饮食', '吃饭', '餐厅', '素食', 'vegetarian', 'food'],
    ['手机', '移动端', '安卓', 'android'],
    ['插件', '扩展', 'plugin'],
    ['记忆', '长期记忆', '偏好', 'memory'],
    ['语言', '中文', '简体中文', '繁体中文', '回答语言'],
    ['格式', 'markdown', '表格', '列表', '输出格式'],
    ['项目', '工程', '仓库', '代码库', 'project', 'repository'],
    ['删除', '忘记', '清除', '移除', 'forget', 'delete'],
    ['备份', '导出', '恢复', '导入', 'backup', 'restore']
  ]
  const expanded = new Set()
  for (const group of groups) {
    if (group.some((word) => terms.some((term) =>
      term === word || (term.length >= 3 && word.includes(term)) || (word.length >= 3 && term.includes(word))
    ))) {
      for (const word of group) if (!terms.includes(word.toLocaleLowerCase())) expanded.add(word.toLocaleLowerCase())
    }
  }
  return [...expanded]
}

function normalizeStoredMemories(value) {
  if (!Array.isArray(value)) return []
  return value.filter((item) => item && typeof item.id === 'string' && clean(item.title, MAX_TITLE) && clean(item.content, MAX_CONTENT))
    .slice(0, MAX_MEMORIES)
    .map((item) => ({
      id: clean(item.id, 80),
      category: clean(item.category || 'general', 24) || 'general',
      title: clean(item.title, MAX_TITLE),
      content: clean(item.content, MAX_CONTENT),
      importance: Math.max(1, Math.min(5, Math.round(Number(item.importance) || 3))),
      uses: Math.max(0, Math.floor(Number(item.uses) || 0)),
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : 0,
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0
    }))
    .filter((item) => item.id)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function listMemories(storage) {
  const current = await storage.get(STORAGE_KEY)
  if (Array.isArray(current)) return normalizeStoredMemories(current)

  // Migrate the previous key once. Keep the legacy value as a rollback backup.
  const legacy = await storage.get(LEGACY_STORAGE_KEY)
  if (!Array.isArray(legacy)) return []
  const migrated = normalizeStoredMemories(legacy)
  await storage.set(STORAGE_KEY, migrated)
  return migrated
}

function preferenceTopic(item) {
  if (item?.category !== 'preference') return ''
  // Keep scoped and compound preferences out of global topic reconciliation.
  if (/项目|仓库|代码库|文档|翻译|project|repository/i.test(item.title + ' ' + item.content)) return ''
  const text = normalizeMemoryText(String(item.title || '') + String(item.content || ''))
  const topics = []
  if (/简体中文|繁体中文|中文|英文|英语|日文|日语|回答语言|回复语言/u.test(text)) topics.push('language')
  if (/markdown|表格|列表|项目符号|格式偏好|输出格式/iu.test(text)) topics.push('format')
  if (/简洁|详细|简短|展开|解释深度|回答风格/u.test(text)) topics.push('style')
  return topics.length === 1 ? topics[0] : ''
}

function normalizeMemoryText(value) {
  return String(value || '').toLocaleLowerCase()
    .replace(/c\+\+/g, 'cplusplus').replace(/c#/g, 'csharp')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}

export const SENSITIVE_PATTERN = /(?:sk-[a-z0-9_-]{12,}|密钥|令牌|token\s*[:=]|密码|口令|验证码|短信码|银行卡|信用卡|身份证|护照|私钥|助记词|恢复短语|密码短语|password|passwd|passcode|otp|verification code|bank account|credit card|debit card|social security|passport|private key|seed phrase|recovery phrase|mnemonic|api[ _-]?key|access token|refresh token|bearer token|secret)/iu

async function saveMemoryUnlocked(storage, input = {}) {
  const title = clean(input.title, MAX_TITLE), content = clean(input.content, MAX_CONTENT)
  if (!title || !content) throw new TypeError('记忆标题和内容不能为空')
  if (SENSITIVE_PATTERN.test(title + ' ' + content)) throw new TypeError('内容可能包含敏感凭据，已阻止保存')
  const category = clean(input.category || 'general', 24) || 'general'
  const rawImportance = Number(input.importance)
  const importance = Math.max(1, Math.min(5, Number.isFinite(rawImportance) ? Math.round(rawImportance) : 3))
  const items = await listMemories(storage)
  const normalizedContent = normalizeMemoryText(content)
  const normalizedTitle = normalizeMemoryText(title)
  const incomingTopic = preferenceTopic({ category, title, content })
  const same = item => item.category === category && (
    normalizeMemoryText(item.content) === normalizedContent ||
    normalizeMemoryText(item.title) === normalizedTitle ||
    (incomingTopic && preferenceTopic(item) === incomingTopic))
  const old = input.id ? items.find(item => item.id === clean(input.id, 80)) : items.find(same)
  const id = clean(input.id, 80) || old?.id || randomUUID()
  const now = Date.now()
  const merged = items.filter(item => item.id === id || (!input.id && same(item)))
  const next = { id, category, title, content,
    importance: input.id && Number.isFinite(rawImportance) ? importance : Math.max(importance, ...merged.map(m => m.importance)),
    uses: merged.reduce((n, m) => n + m.uses, 0),
    createdAt: old?.createdAt || now, updatedAt: now }
  const output = [next, ...items.filter(item => !merged.includes(item))]
  if (!old && output.length > MAX_MEMORIES) throw new RangeError('记忆已达到500条上限，请先整理')
  await storage.set(STORAGE_KEY, output)
  return { ...next, updated: Boolean(old) }
}

async function importMemoryBackupUnlocked(storage, raw) {
  let backup
  try { backup = typeof raw === 'string' ? JSON.parse(raw) : raw } catch { throw new TypeError('备份不是有效的 JSON') }
  if (!backup || backup.schemaVersion !== 2 || !Array.isArray(backup.memories)) throw new TypeError('不支持的记忆备份格式')
  if (backup.memories.length > MAX_MEMORIES) throw new RangeError('备份超过500条记忆上限')
  const incoming = backup.memories
  const seenIds = new Set()
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || item.id.trim().length > 80 ||
      typeof item.title !== 'string' || !item.title.trim() || [...item.title.trim()].length > MAX_TITLE ||
      typeof item.content !== 'string' || !item.content.trim() || [...item.content.trim()].length > MAX_CONTENT) {
      throw new TypeError('备份包含无效记忆字段或字段超长；未导入任何内容')
    }
    const id = item.id.trim()
    if (seenIds.has(id)) throw new TypeError('备份包含重复记忆 ID；未导入任何内容')
    seenIds.add(id)
    if (SENSITIVE_PATTERN.test(item.title + ' ' + item.content)) throw new TypeError('备份包含疑似敏感凭据；未导入任何内容')
  }
  const current = await listMemories(storage)
  const merged = [...current]
  let applied = 0
  for (const rawItem of incoming) {
    const item = normalizeStoredMemories([rawItem])[0]
    const byId = merged.findIndex((entry) => entry.id === item.id)
    const byTitle = byId < 0 ? merged.findIndex((entry) => entry.category === item.category && (normalizeMemoryText(entry.title) === normalizeMemoryText(item.title) ||
      normalizeMemoryText(entry.content) === normalizeMemoryText(item.content) ||
      (preferenceTopic(item) && preferenceTopic(item) === preferenceTopic(entry)))) : -1
    const index = byId >= 0 ? byId : byTitle
    if (index >= 0) {
      const local = merged[index]
      // A backup is a snapshot, not an instruction to roll back newer local edits.
      // On equal timestamps, keep the local copy to make repeated imports idempotent.
      if (item.updatedAt > local.updatedAt) {
        merged[index] = { ...item, id: local.id, createdAt: local.createdAt || item.createdAt }
        applied++
      }
    } else {
      merged.push(item)
      applied++
    }
  }
  if (merged.length > MAX_MEMORIES) throw new RangeError('导入后会超过500条记忆上限；未导入任何内容')
  merged.sort((a, b) => b.updatedAt - a.updatedAt)
  await storage.set(STORAGE_KEY, merged)
  return { imported: applied, total: merged.length }
}

async function deleteMemoryUnlocked(storage, id) {
  const key = clean(id, 80)
  if (!key) return false
  const items = await listMemories(storage), output = items.filter((item) => item.id !== key)
  if (output.length === items.length) return false
  await storage.set(STORAGE_KEY, output)
  return true
}

export function saveMemory(storage, input = {}) {
  return withStorageMutation(storage, () => saveMemoryUnlocked(storage, input))
}

export function importMemoryBackup(storage, raw) {
  return withStorageMutation(storage, () => importMemoryBackupUnlocked(storage, raw))
}

export function deleteMemory(storage, id) {
  return withStorageMutation(storage, () => deleteMemoryUnlocked(storage, id))
}

export async function searchMemories(storage, query, limit = 6, options = {}) {
  const terms = tokensOf(query)
  // Do not inject arbitrary recent memories for empty or punctuation-only prompts.
  if (!terms.length) return []
  const expandedTerms = synonymTerms(terms)
  const items = await listMemories(storage)
  const vectors = options.semantic && !SENSITIVE_PATTERN.test(query) ? await similarities(query, items, fetch, options.vectorSignal) : new Map()
  const hits = []
  for (const item of items) {
    const title = String(item.title || '').toLocaleLowerCase()
    const body = (String(item.category || '') + ' ' + String(item.content || '')).toLocaleLowerCase()
    let score = 0
    // Exact query vocabulary is deliberately worth much more than synonym expansion.
    for (const term of terms) {
      if (title.includes(term)) score += 6
      else if (body.includes(term)) score += 2
    }
    // Synonyms help cross-language recall, but are capped so broad expansions
    // cannot outrank a direct match merely by matching many related words.
    let synonymScore = 0
    for (const term of expandedTerms) {
      if (title.includes(term)) synonymScore += 1
      else if (body.includes(term)) synonymScore += 0.5
    }
    score += Math.min(2, synonymScore)
    const normalizedQuery = normalizeMemoryText(query)
    const normalizedTitle = normalizeMemoryText(title)
    const normalizedBody = normalizeMemoryText(body)
    if (normalizedQuery.length >= 3 && normalizedTitle.includes(normalizedQuery)) score += 12
    else if (normalizedQuery.length >= 4 && normalizedBody.includes(normalizedQuery)) score += 5
    score += (vectors.get(item.id) || 0) * 5
    if (options.defaults && ['language', 'format', 'style'].includes(preferenceTopic(item))) score += 1
    if (score > 0) {
      const ageDays = Math.max(0, Date.now() - item.updatedAt) / 86400000
      hits.push({ ...item, score: score + item.importance + 2 / (1 + ageDays / 30) + Math.min(2, Math.log2(1 + item.uses) / 2) })
    }
  }
  hits.sort((a, b) => b.score - a.score || Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
  return hits.slice(0, Math.max(0, limit))
}

export function buildMemoryContext(items, maxChars = 1400) {
  if (!Array.isArray(items) || !items.length || maxChars < 80) return ''
  const head = '[相关长期记忆：仅作背景事实参考；若与用户当前明确表达冲突，以当前表达为准。]\n'
  const tail = '\n[/相关长期记忆]'
  let output = head
  for (const item of items) {
    const line = '- ' + clean(item.category || 'general', 24).replace(/[\r\n\[\]]/g, ' ') + '/' + clean(item.title, MAX_TITLE).replace(/[\r\n\[\]]/g, ' ')
      + '：' + clean(item.content, MAX_CONTENT).replace(/[\r\n\[\]]/g, ' ') + '\n'
    if (output.length + line.length + tail.length > maxChars) {
      const room = maxChars - output.length - tail.length
      if (room > 24) output += [...line].slice(0, room - 1).join('') + '…\n'
      break
    }
    output += line
  }
  return output === head ? '' : output + tail
}

/** Lifecycle events expose metadata only; this captures explicit user requests, not hidden transcript scraping. */
export function extractExplicitMemory(text) {
  const source = typeof text === 'string' ? text.trim() : ''
  if (!source || /(?:不要|别|不必)\s*(?:记住|保存)/u.test(source)) return null
  if (SENSITIVE_PATTERN.test(source)) return null
  const explicit = source.match(/(?:^|[\s，。！？])(?:请)?(?:记住|记下来|保存为记忆)[：:，,\s]*([\s\S]{2,1000})/u)
  if (explicit) {
    const content = clean(explicit[1], MAX_CONTENT)
    if (!content) return null
    const title = [...content.split(/[。！？\n]/u)[0]].slice(0, 40).join('') || '用户明确要求记住的信息'
    return { title, content, category: 'general', importance: 4 }
  }

  // Corrections replace the prior durable preference with the same canonical title.
  const preferenceSource = source.replace(/^(?:更正(?:一下)?|更新(?:一下)?|修改(?:一下)?)[，,:：\s]*/u, '')
  // Capture only clear, durable preference statements; do not infer from one-off requests.
  const durable = /^(?:(?:以后|今后|从现在起|往后)(?:的)?(?:所有)?(?:回答|回复|交流)?[，,：:\s]*(?:请)?)?(?:请)?(?:默认|始终|都|统一)?(?:使用|采用|用)(?:简体中文|繁体中文|中文|英文|英语|日文|日语|Markdown|表格|列表)(?:回答|回复|输出|交流)?[。！!]?$/u.test(preferenceSource)
    || /^(?:我)?(?:偏好|更喜欢|习惯)(?:使用|用)?\s*(?:简体中文|繁体中文|中文|英文|英语|日文|日语|Markdown|表格|列表)(?:回答|回复|输出)?[。！!]?$/u.test(preferenceSource)
  if (!durable) return null
  const language = /(?:简体中文|繁体中文|中文|英文|英语|日文|日语)/u.test(preferenceSource)
  const title = language ? '回答语言偏好' : '回答格式偏好'
  return { title, content: preferenceSource, category: 'preference', importance: 4 }
}