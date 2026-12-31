// dsh-gpt-memory · DSH Web settings page
window.__ModuleLoader__.load({
  id: 'dsh-gpt-memory',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const inject = ['slots']
    const BASE = '/dsh-gpt-memory'

    const T = {
      text: 'var(--dsw-alias-label-primary, #1f2328)',
      sub: 'var(--dsw-alias-label-secondary, #59636e)',
      muted: 'var(--dsw-alias-label-tertiary, #6e7781)',
      card: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, #ffffff))',
      soft: 'var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-2, #f6f8fa))',
      field: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      stroke: 'var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2, rgba(110,119,129,.28)))',
      accent: 'var(--dsw-alias-state-business-primary, #3b82f6)',
      accentBg: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 12%, transparent)',
      danger: 'var(--dsw-alias-state-error, #d1242f)',
      dangerBg: 'color-mix(in srgb, var(--dsw-alias-state-error, #d1242f) 10%, transparent)',
      success: 'var(--dsw-alias-state-success, #1a7f37)',
      radius: 'var(--dsw-radius-md, 10px)',
      shadow: '0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.04)'
    }

    async function request(path, options) {
      let response
      try {
        response = await fetch(BASE + path, Object.assign({ cache: 'no-store' }, options || {}))
      } catch {
        throw new Error('无法连接 DSH 服务，请确认当前页面由 DSH 提供')
      }
      let data = null
      try { data = await response.json() } catch { /* handled below */ }
      if (!response.ok || !data || data.ok === false) {
        const messages = {
          authentication_required: '当前连接未通过身份验证',
          management_forbidden: '此页面无权访问记忆管理接口（仅允许本机 DSH 页面）',
          management_unavailable: '记忆管理服务暂不可用'
        }
        const code = data && data.error
        throw new Error((code && messages[code]) || (data && data.error) || '请求失败（HTTP ' + response.status + '）')
      }
      return data
    }

    const getJson = (path) => request(path)
    const postJson = (path, body) => request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {})
    })

    function formatTime(value) {
      const d = new Date(Number(value) || value)
      if (Number.isNaN(d.getTime())) return ''
      const pad = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
        + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
    }

    function Logo(props) {
      const size = (props && props.size) || 40
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', fill: 'none',
        'aria-hidden': 'true', style: { flex: 'none', display: 'block' }
      },
        h('defs', null,
          h('linearGradient', { id: 'dshGptMemoryLogo', x1: '4', y1: '3', x2: '32', y2: '33', gradientUnits: 'userSpaceOnUse' },
            h('stop', { stopColor: '#4C8DFF' }),
            h('stop', { offset: '1', stopColor: '#8B5CF6' }))),
        h('rect', { x: '2', y: '2', width: '32', height: '32', rx: '9', fill: 'url(#dshGptMemoryLogo)' }),
        h('path', {
          d: 'M11 24V12l7 8 7-8v12', stroke: '#fff', strokeWidth: '2.6',
          strokeLinecap: 'round', strokeLinejoin: 'round'
        }),
        h('circle', { cx: '11', cy: '26', r: '2', fill: '#BFDBFE' }),
        h('circle', { cx: '25', cy: '26', r: '2', fill: '#DDD6FE' }),
        h('path', { d: 'M13 26h10', stroke: 'rgba(255,255,255,.55)', strokeWidth: '1.6', strokeLinecap: 'round' }))
    }

    function Button(props) {
      const kind = props.kind || 'default'
      const base = {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
        minHeight: '34px', padding: '6px 12px', borderRadius: T.radius, cursor: 'pointer',
        fontSize: '13px', fontWeight: 550, lineHeight: 1.2, whiteSpace: 'nowrap',
        border: '1px solid ' + (kind === 'primary' ? T.accent : T.stroke),
        color: kind === 'danger' ? T.danger : kind === 'primary' ? '#fff' : T.text,
        background: kind === 'primary' ? T.accent : kind === 'danger' ? T.dangerBg : kind === 'ghost' ? 'transparent' : T.card,
        opacity: props.disabled ? 0.55 : 1,
        fontFamily: 'inherit'
      }
      return h('button', Object.assign({}, props, {
        type: props.type || 'button',
        disabled: props.disabled,
        style: Object.assign(base, props.style || {})
      }))
    }

    const inputStyle = {
      width: '100%', boxSizing: 'border-box', minHeight: '38px', padding: '8px 11px',
      borderRadius: T.radius, border: '1px solid ' + T.stroke, background: T.field,
      color: T.text, fontSize: '14px', lineHeight: 1.5, outline: 'none', fontFamily: 'inherit'
    }

    function MemoryPanel() {
      const [mode, setMode] = useState(null)
      const [historyRows, setHistoryRows] = useState(null)
      const manageHistory = async (id) => {
        setSaving(true)
        try {
          if (id) {
            const result = await postJson('/history/delete', { id })
            flash(result.deleted ? '已删除历史消息' : '该消息已不存在')
          }
          setHistoryRows((await getJson('/history')).entries)
        } catch (err) { setError(String(err.message || err)) }
        finally { setSaving(false) }
      }
      const updateMode = async (patch) => {
        setSaving(true)
        try {
          if (patch) setMode((await postJson('/settings', patch)).mode)
          else {
            await postJson('/history/clear', {})
            setHistoryRows(null)
          }
          flash(patch ? '记忆设置已更新' : '插件历史已清空')
        } catch (err) { setError(String(err.message || err)) }
        finally { setSaving(false) }
      }
      const [items, setItems] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [query, setQuery] = useState('')
      const [editing, setEditing] = useState(null)
      const [saving, setSaving] = useState(false)
      const [confirmId, setConfirmId] = useState('')
      const [importing, setImporting] = useState(false)
      const fileRef = useRef(null)

      const flash = (message) => {
        setNotice(message)
        setError('')
      }

      const load = useCallback(async () => {
        setLoading(true)
        try {
          const data = await getJson('/memories')
          setMode(data.mode)
          setItems(Array.isArray(data.memories) ? data.memories : [])
          setError('')
        } catch (err) {
          setError(String((err && err.message) || err))
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const filtered = useMemo(() => {
        const q = query.trim().toLocaleLowerCase()
        if (!q) return items
        return items.filter((item) =>
          String(item.title || '').toLocaleLowerCase().includes(q) ||
          String(item.content || '').toLocaleLowerCase().includes(q) ||
          String(item.category || '').toLocaleLowerCase().includes(q)
        )
      }, [items, query])

      const categories = useMemo(() => {
        const counts = new Map()
        for (const item of items) {
          const category = item.category || 'general'
          counts.set(category, (counts.get(category) || 0) + 1)
        }
        return [...counts.entries()].sort((a, b) => b[1] - a[1])
      }, [items])

      const startCreate = () => {
        setConfirmId('')
        setError('')
        setEditing({ id: '', category: 'general', title: '', content: '', importance: 3 })
      }

      const startEdit = (item) => {
        setConfirmId('')
        setError('')
        setEditing({
          id: item.id,
          category: item.category || 'general',
          title: item.title || '',
          content: item.content || '',
          importance: Number(item.importance) || 3
        })
      }

      const save = async () => {
        if (!editing || saving) return
        if (!editing.title.trim() || !editing.content.trim()) {
          setError('标题和内容不能为空')
          return
        }
        setSaving(true)
        setError('')
        try {
          await postJson('/save', {
            id: editing.id || undefined,
            category: editing.category.trim() || 'general',
            title: editing.title,
            content: editing.content,
            importance: Number(editing.importance) || 3
          })
          setEditing(null)
          setQuery('')
          await load()
          flash('记忆已保存')
        } catch (err) {
          setError(String((err && err.message) || err))
        } finally {
          setSaving(false)
        }
      }

      const remove = async (id) => {
        setError('')
        try {
          await postJson('/delete', { id })
          setConfirmId('')
          await load()
          flash('记忆已删除')
        } catch (err) {
          setError(String((err && err.message) || err))
        }
      }

      const exportBackup = async () => {
        setError('')
        try {
          const data = await getJson('/export')
          const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = 'dsh-gpt-memory-backup-' + new Date().toISOString().slice(0, 10) + '.json'
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          flash('备份已导出')
        } catch (err) {
          setError(String((err && err.message) || err))
        }
      }

      const importBackup = async (event) => {
        const file = event.target.files && event.target.files[0]
        if (!file) return
        setImporting(true)
        setError('')
        try {
          const text = await file.text()
          const data = await postJson('/import', { json: text })
          await load()
          flash('备份已合并：更新 ' + data.imported + ' 条，当前共 ' + data.total + ' 条')
        } catch (err) {
          setError(String((err && err.message) || err))
        } finally {
          setImporting(false)
          if (fileRef.current) fileRef.current.value = ''
        }
      }

      const page = {
        width: '100%', maxWidth: '960px', margin: '0 auto', padding: '4px 4px 32px',
        color: T.text, fontSize: '14px', boxSizing: 'border-box'
      }

      return h('div', { style: page },
        // Header
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap',
            padding: '18px 20px', borderRadius: 'calc(' + T.radius + ' + 4px)',
            border: '1px solid ' + T.stroke,
            background: 'linear-gradient(135deg, color-mix(in srgb, ' + T.accent + ' 10%, transparent), transparent 62%), ' + T.card,
            boxShadow: T.shadow, marginBottom: '14px'
          }
        },
          h(Logo, { size: 46 }),
          h('div', { style: { flex: '1 1 220px', minWidth: 0 } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              h('h2', { style: { margin: 0, fontSize: '20px', fontWeight: 700, letterSpacing: '-0.01em' } }, 'dsh-gpt-memory'),
              h('span', {
                style: {
                  fontSize: '12px', fontWeight: 600, padding: '2px 8px', borderRadius: '999px',
                  color: T.accent, background: T.accentBg, border: '1px solid color-mix(in srgb, ' + T.accent + ' 28%, transparent)'
                }
              }, items.length + ' 条记忆')
            ),
            h('div', { style: { marginTop: '4px', color: T.sub, fontSize: '13px' } },
              '跨会话长期记忆：对话发送前自动检索，保存在本机，不会上传。'
            )
          ),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(Button, { onClick: load, disabled: loading }, loading ? '刷新中…' : '刷新'),
            h(Button, { onClick: exportBackup, disabled: loading }, '导出备份'),
            h(Button, { onClick: () => fileRef.current && fileRef.current.click(), disabled: importing }, importing ? '导入中…' : '导入备份'),
            h('input', {
              ref: fileRef, type: 'file', accept: 'application/json,.json',
              onChange: importBackup, style: { display: 'none' }
            }),
            h(Button, { kind: 'primary', onClick: startCreate }, '＋ 新增记忆')
          )
        ),

        mode ? h('section', { style: { background: T.card, borderRadius: T.radius, padding: '14px', marginBottom: '14px' } },
          h('strong', null, mode.temporary ? '临时聊天中 · 所有会话暂停记忆' : '记忆设置'),
          ...Object.entries({
            temporary: '全局临时聊天（手动关闭后恢复）',
            saved: '保存并引用长期记忆',
            history: '引用历史消息（记录后续输入，最多 100 条，召回最近 30 天）',
            semantic: '使用本机 Ollama 的 bge-m3 模型进行向量检索'
          }).map(([key, title]) => h('label', { key, style: { display: 'block', margin: '10px 0', fontSize: '13px' } },
            h('input', { type: 'checkbox', checked: mode[key], disabled: saving || (mode.temporary && key !== 'temporary'),
              onChange: () => updateMode({ [key]: !mode[key] }) }), ' ', title)),
          h(Button, { disabled: saving, onClick: () => historyRows ? setHistoryRows(null) : manageHistory() },
            historyRows ? '收起历史' : '查看插件历史'),
          historyRows ? h('div', { style: { maxHeight: '320px', overflowY: 'auto', margin: '12px 0' } },
            historyRows.length ? historyRows.map(row => h('article', { key: row.id,
              style: { padding: '10px', borderBottom: '1px solid ' + T.stroke, overflowWrap: 'anywhere' } },
              h('small', null, formatTime(row.updatedAt)),
              h('p', { style: { whiteSpace: 'pre-wrap' } }, row.content),
              h(Button, { disabled: saving, onClick: () => {
                if (window.confirm('删除这条插件历史消息？')) manageHistory(row.id)
              } }, '删除此条')
            )) : '暂无插件历史'
          ) : null,
          h(Button, { disabled: saving, onClick: () => {
            if (window.confirm('确定清空插件记录的历史消息？此操作无法撤销。')) updateMode(null)
          } }, '清空插件历史')
        ) : null,

        // Feedback
        error ? h('div', {
          role: 'alert',
          style: {
            padding: '10px 12px', borderRadius: T.radius, marginBottom: '12px',
            border: '1px solid color-mix(in srgb, ' + T.danger + ' 38%, transparent)',
            background: T.dangerBg, color: T.danger, fontSize: '13px', whiteSpace: 'pre-wrap'
          }
        }, error) : null,
        notice ? h('div', {
          role: 'status',
          style: {
            padding: '10px 12px', borderRadius: T.radius, marginBottom: '12px',
            border: '1px solid color-mix(in srgb, ' + T.success + ' 35%, transparent)',
            background: 'color-mix(in srgb, ' + T.success + ' 8%, transparent)',
            color: T.success, fontSize: '13px'
          }
        }, notice) : null,

        // Editing form
        editing ? h('div', {
          style: {
            border: '1px solid color-mix(in srgb, ' + T.accent + ' 36%, ' + T.stroke + ')',
            borderRadius: 'calc(' + T.radius + ' + 2px)', background: T.card,
            padding: '16px', marginBottom: '14px', boxShadow: T.shadow
          }
        },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' } },
            h('div', { style: { fontWeight: 650, fontSize: '15px' } }, editing.id ? '编辑记忆' : '新增记忆'),
            h(Button, { kind: 'ghost', onClick: () => setEditing(null), disabled: saving, style: { padding: '4px 8px' } }, '关闭')
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '10px' } },
            h('label', { style: { display: 'grid', gap: '5px', fontSize: '12px', color: T.sub } },
              '标题',
              h('input', {
                style: inputStyle, value: editing.title, maxLength: 100, autoFocus: true,
                placeholder: '简短标题，例如：回答语言偏好',
                onChange: (e) => setEditing(Object.assign({}, editing, { title: e.target.value }))
              })
            ),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 130px', gap: '10px' } },
              h('label', { style: { display: 'grid', gap: '5px', fontSize: '12px', color: T.sub } },
                '类别',
                h('input', {
                  style: inputStyle, value: editing.category, maxLength: 24, list: 'dsh-gpt-memory-categories',
                  placeholder: 'general',
                  onChange: (e) => setEditing(Object.assign({}, editing, { category: e.target.value }))
                }),
                h('datalist', { id: 'dsh-gpt-memory-categories' },
                  ['preference', 'project', 'workflow', 'general'].map((value) => h('option', { key: value, value })))
              ),
              h('label', { style: { display: 'grid', gap: '5px', fontSize: '12px', color: T.sub } },
                '重要度',
                h('select', {
                  style: Object.assign({}, inputStyle, { padding: '8px 8px' }),
                  value: String(editing.importance),
                  onChange: (e) => setEditing(Object.assign({}, editing, { importance: Number(e.target.value) }))
                }, [1, 2, 3, 4, 5].map((n) => h('option', { key: n, value: n }, n + ' / 5')))
              )
            )
          ),
          h('label', { style: { display: 'grid', gap: '5px', fontSize: '12px', color: T.sub, marginTop: '10px' } },
            '内容',
            h('textarea', {
              style: Object.assign({}, inputStyle, { minHeight: '108px', resize: 'vertical' }),
              value: editing.content, maxLength: 2000,
              placeholder: '这条记忆需要长期保留的内容…',
              onChange: (e) => setEditing(Object.assign({}, editing, { content: e.target.value }))
            })
          ),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
            h(Button, { onClick: () => setEditing(null), disabled: saving }, '取消'),
            h(Button, { kind: 'primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存记忆')
          )
        ) : null,

        // Search
        h('div', {
          style: {
            display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap',
            marginBottom: '12px'
          }
        },
          h('div', { style: { position: 'relative', flex: '1 1 240px', minWidth: 0 } },
            h('input', {
              style: Object.assign({}, inputStyle, { paddingLeft: '34px' }),
              value: query, onChange: (e) => setQuery(e.target.value),
              placeholder: '搜索标题、内容或类别…', 'aria-label': '搜索记忆'
            }),
            h('svg', {
              width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
              style: { position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: T.muted }
            }, h('path', { d: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm5.5-1.5L21 21', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round' }))
          ),
          categories.slice(0, 4).map(([category, count]) =>
            h('button', {
              key: category,
              onClick: () => setQuery(query === category ? '' : category),
              style: {
                border: '1px solid ' + (query === category ? T.accent : T.stroke),
                background: query === category ? T.accentBg : T.card,
                color: query === category ? T.accent : T.sub,
                borderRadius: '999px', padding: '5px 10px', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit'
              }
            }, category + ' · ' + count)
          )
        ),

        // List
        loading && !items.length
          ? h('div', { style: { padding: '44px 20px', textAlign: 'center', color: T.sub, border: '1px dashed ' + T.stroke, borderRadius: T.radius } }, '正在读取长期记忆…')
          : filtered.length === 0
            ? h('div', {
                style: {
                  padding: '36px 20px', textAlign: 'center', color: T.sub,
                  border: '1px dashed ' + T.stroke, borderRadius: T.radius, background: T.soft
                }
              },
                h('div', { style: { fontWeight: 600, color: T.text, marginBottom: '6px' } }, items.length ? '没有匹配的记忆' : '还没有长期记忆'),
                h('div', { style: { fontSize: '13px' } }, items.length ? '换个关键词试试，或清空搜索。' : '在对话中告诉 AI「记住……」，或点右上角「新增记忆」。')
              )
            : h('div', { style: { display: 'grid', gap: '10px' } },
                filtered.map((item) => {
                  const importance = Math.max(1, Math.min(5, Number(item.importance) || 3))
                  return h('article', {
                    key: item.id,
                    style: {
                      border: '1px solid ' + T.stroke, borderRadius: 'calc(' + T.radius + ' + 2px)',
                      background: T.card, padding: '14px 16px', boxShadow: T.shadow
                    }
                  },
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                      h('span', {
                        style: {
                          fontSize: '12px', fontWeight: 600, color: T.accent, background: T.accentBg,
                          borderRadius: '999px', padding: '2px 8px'
                        }
                      }, item.category || 'general'),
                      h('h3', { style: { margin: '0', flex: '1 1 200px', fontSize: '15px', fontWeight: 650, lineHeight: 1.4, color: T.text } }, item.title),
                      h('span', {
                        title: '重要度 ' + importance + '/5', 'aria-label': '重要度 ' + importance + ' / 5',
                        style: { fontSize: '12px', color: '#f59e0b', letterSpacing: '1px', flex: 'none' }
                      }, '★'.repeat(importance) + '☆'.repeat(5 - importance))
                    ),
                    h('p', {
                      style: {
                        margin: '8px 0 0', color: T.text, fontSize: '14px', lineHeight: 1.7,
                        whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'
                      }
                    }, item.content),
                    h('div', {
                      style: {
                        display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap',
                        marginTop: '10px', paddingTop: '9px', borderTop: '1px solid ' + T.stroke
                      }
                    },
                      h('span', { style: { fontSize: '12px', color: T.muted, marginRight: 'auto' } },
                        '更新于 ' + formatTime(item.updatedAt || item.createdAt)
                      ),
                      confirmId === item.id
                        ? h(React.Fragment, null,
                            h(Button, { kind: 'danger', onClick: () => remove(item.id) }, '确认删除'),
                            h(Button, { kind: 'ghost', onClick: () => setConfirmId('') }, '取消')
                          )
                        : h(React.Fragment, null,
                            h(Button, { kind: 'ghost', onClick: () => startEdit(item) }, '编辑'),
                            h(Button, { kind: 'ghost', onClick: () => { setNotice(''); setConfirmId(item.id) } }, '删除')
                          )
                    )
                  )
                })
              ),

        h('div', { style: { marginTop: '14px', fontSize: '12px', color: T.muted, lineHeight: 1.6 } },
          '最多保存 500 条；密码、验证码、密钥等敏感内容会被自动拒绝。备份格式与 memory_export / memory_import 通用。'
        )
      )
    }

    function MemoryNavIcon(props) {
      return h(Logo, { size: (props && props.size) || 18 })
    }

    function MemoryMainPanel() {
      return h('div', {
        style: {
          minHeight: '100%', boxSizing: 'border-box', overflowY: 'auto',
          padding: '22px 26px 44px', background: 'var(--dsw-alias-bg-layer-1, #ffffff)'
        }
      }, h(MemoryPanel))
    }

    function apply(ctx) {
      const slots = ctx.get('slots')
      if (slots === undefined) return
      slots.inject('main', () =>
        slots.register(
          { name: 'main', key: 'dsh-gpt-memory' },
          () => h(MemoryMainPanel)
        )
      )
      slots.inject('sidebar.panellist', () =>
        slots.register(
          { name: 'sidebar.panellist', id: 'dsh-gpt-memory', order: 52, label: () => 'dsh-gpt-memory' },
          MemoryNavIcon
        )
      )
      slots.inject('settings.section', () =>
        slots.register(
          { name: 'settings.section', id: 'dsh-gpt-memory', order: 52, label: () => 'dsh-gpt-memory' },
          () => h(MemoryPanel)
        )
      )
      slots.inject('settings.section.icon', () =>
        slots.register(
          { name: 'settings.section.icon', id: 'dsh-gpt-memory', order: 52 },
          () => h(Logo, { size: 16 })
        )
      )
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  }
})
