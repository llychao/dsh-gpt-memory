// Optional loopback-only Ollama adapter. Never redirect private text.
export async function similarities(query, items, request = fetch, signal = AbortSignal.timeout(1800)) {
  const scores = new Map()
  try {
    let q
    for (let i = 0; i < items.length; i += 32) {
      const batch = items.slice(i, i + 32)
      const input = batch.map(m => m.title + ' ' + m.content)
      if (!q) input.unshift(query)
      const response = await request('http://127.0.0.1:11434/api/embed', {
        method: 'POST', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'bge-m3', input })
      })
      if (!response.ok) break
      const { embeddings } = await response.json()
      if (!q) q = embeddings.shift()
      const norm = v => Math.hypot(...v)
      batch.forEach((m, j) => {
        const v = embeddings[j]
        if (v.length !== q.length) return
        const cosine = v.reduce((sum, x, k) => sum + x * q[k], 0) / (norm(q) * norm(v))
        if (Number.isFinite(cosine) && cosine >= 0.6) scores.set(m.id, cosine)
      })
    }
  } catch { /* Offline or slow model: retain lexical results. */ }
  return scores
}
