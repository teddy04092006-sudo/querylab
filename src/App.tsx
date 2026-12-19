import { useEffect, useRef, useState } from 'react'
import Editor, { OnMount } from '@monaco-editor/react'
import type { Database } from 'sql.js'
import { Play, Download, Upload, History } from 'lucide-react'
import { BarChart, Bar, LineChart, Line, PieChart, Pie, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { createDb, schemaOf, importCsv } from './db/engine'

type Res = { columns: string[]; values: unknown[][] }
type Hist = { sql: string; ms: number; rows: number; at: string }
const SAMPLES = [
  'SELECT c.city, COUNT(*) AS orders FROM Orders o JOIN Customers c ON c.id=o.customer_id GROUP BY c.city;',
  'SELECT category, ROUND(AVG(price),1) AS avg_price FROM Products GROUP BY category HAVING COUNT(*)>1;',
  'SELECT s.major, ROUND(AVG(g.score),2) AS avg FROM Students s JOIN Enrollments e ON e.student_id=s.id JOIN Grades g ON g.enrollment_id=e.id GROUP BY s.major;',
]
const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T } catch { return d } }

export default function App() {
  const [db, setDb] = useState<Database | null>(null)
  const [schema, setSchema] = useState<Record<string, string[]>>({})
  const [sql, setSql] = useState(SAMPLES[0])
  const [res, setRes] = useState<Res | null>(null)
  const [plan, setPlan] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<'grid' | 'plan' | 'chart'>('grid')
  const [hist, setHist] = useState<Hist[]>(() => load('ql_hist', []))
  const [chart, setChart] = useState<'bar' | 'line' | 'pie'>('bar')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ c: number; d: 1 | -1 } | null>(null)
  const [page, setPage] = useState(0)
  const edRef = useRef<Parameters<OnMount>[0] | null>(null)
  const schemaRef = useRef(schema)
  schemaRef.current = schema

  const open = async (seed: 'shop' | 'uni') => { const d = await createDb(seed); setDb(d); setSchema(schemaOf(d)); setRes(null); setErr('') }
  useEffect(() => { open('shop') }, [])
  useEffect(() => localStorage.setItem('ql_hist', JSON.stringify(hist.slice(0, 50))), [hist])

  const mount: OnMount = (ed, monaco) => {
    edRef.current = ed
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => document.getElementById('run')?.click())
    monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (m: any, p: any) => {
        const w = m.getWordUntilPosition(p)
        const range = { startLineNumber: p.lineNumber, endLineNumber: p.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn }
        const items = Object.entries(schemaRef.current).flatMap(([t, cs]) => [
          { label: t, kind: monaco.languages.CompletionItemKind.Struct, insertText: t, range },
          ...cs.map(c => ({ label: c, detail: t, kind: monaco.languages.CompletionItemKind.Field, insertText: c, range })),
        ])
        return { suggestions: items }
      },
    })
  }

  const run = () => {
    if (!db) return
    const ed = edRef.current
    const sel = ed?.getModel()?.getValueInRange(ed.getSelection()!)
    const text = (sel && sel.trim()) || ed?.getValue() || sql
    setErr(''); setSort(null); setPage(0); setQ('')
    const t0 = performance.now()
    try {
      const r = db.exec(text)
      const ms = Math.round((performance.now() - t0) * 100) / 100
      const last = r[r.length - 1] ?? { columns: [], values: [] }
      setRes(last); setSchema(schemaOf(db))
      setHist(h => [{ sql: text, ms, rows: last.values.length, at: new Date().toLocaleTimeString() }, ...h])
      try { setPlan((db.exec('EXPLAIN QUERY PLAN ' + text.trim().replace(/;\s*$/, ''))[0]?.values ?? []).map(v => String(v[3]))) } catch { setPlan([]) }
    } catch (e) { setErr((e as Error).message); setRes(null); setPlan([]) }
  }
  const dl = (name: string, data: BlobPart, type: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click() }
  const exportCsv = () => res && dl('result.csv', [res.columns.join(','), ...res.values.map(r => r.map(x => JSON.stringify(x ?? '')).join(','))].join('\n'), 'text/csv')
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); if (!db) return
    for (const f of Array.from(e.dataTransfer.files).filter(f => f.name.endsWith('.csv'))) {
      try { const t = await importCsv(db, f); setSchema(schemaOf(db)); setSql(`SELECT * FROM "${t}" LIMIT 100;`) } catch (x) { setErr((x as Error).message) }
    }
  }

  let rows = res?.values ?? []
  if (q) rows = rows.filter(r => r.some(x => String(x).toLowerCase().includes(q.toLowerCase())))
  if (sort) rows = [...rows].sort((a, b) => (a[sort.c]! > b[sort.c]! ? 1 : -1) * sort.d)
  const PS = 20
  const chartData = res && res.columns.length >= 2 ? res.values.map(r => ({ name: String(r[0]), value: Number(r[1]) })).filter(d => !isNaN(d.value)) : []
  const scans = plan.filter(p => /^SCAN/.test(p))
  const hint = (p: string) => { const t = p.replace(/^SCAN( TABLE)?\s+/, '').split(' ')[0]; return `CREATE INDEX idx_${t}_col ON ${t}(<cột lọc/JOIN>);` }
  const btn = 'px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-sm flex items-center gap-1.5'

  return (
    <div className="h-screen flex flex-col" onDragOver={e => e.preventDefault()} onDrop={onDrop}>
      <header className="flex items-center gap-2 px-4 py-2 border-b border-slate-700 flex-wrap">
        <b className="text-lg mr-3">QueryLab</b>
        <button className={btn} onClick={() => open('shop')}>E-commerce DB</button>
        <button className={btn} onClick={() => open('uni')}>University DB</button>
        <label className={btn + ' cursor-pointer'}><Upload size={14} />Import CSV
          <input type="file" accept=".csv" hidden onChange={async e => { const f = e.target.files?.[0]; if (f && db) { try { const t = await importCsv(db, f); setSchema(schemaOf(db)); setSql(`SELECT * FROM "${t}" LIMIT 100;`) } catch (x) { setErr((x as Error).message) } } }} /></label>
        <button className={btn} onClick={() => db && dl('querylab.sqlite', db.export() as unknown as BlobPart, 'application/x-sqlite3')}><Download size={14} />Export .sqlite</button>
        <span className="text-xs text-slate-400 ml-auto">Kéo thả file .csv vào trang để tạo bảng</span>
      </header>
      <div className="flex flex-1 min-h-0">
        <aside className="w-60 border-r border-slate-700 overflow-auto p-3 text-sm space-y-3 hidden md:block">
          <div><div className="font-semibold mb-1">Bảng</div>
            {Object.entries(schema).map(([t, cs]) => <div key={t} className="mb-1"><button className="text-sky-400" onClick={() => setSql(`SELECT * FROM ${t} LIMIT 50;`)}>{t}</button><div className="text-xs text-slate-400 font-mono">{cs.join(', ')}</div></div>)}</div>
          <div><div className="font-semibold mb-1">Mẫu</div>
            {SAMPLES.map((s, i) => <button key={i} className="block text-left text-xs text-slate-300 hover:text-white mb-1 truncate w-full" onClick={() => setSql(s)}>{s}</button>)}</div>
          <div><div className="font-semibold mb-1 flex items-center gap-1"><History size={14} />Lịch sử</div>
            {hist.slice(0, 15).map((h, i) => <button key={i} className="block text-left text-xs mb-1 w-full" onClick={() => setSql(h.sql)}><div className="truncate text-slate-300">{h.sql}</div><div className="text-slate-500">{h.at} · {h.ms}ms · {h.rows} dòng</div></button>)}</div>
        </aside>
        <main className="flex-1 flex flex-col min-w-0">
          <div className="h-[40%] relative">
            <Editor language="sql" theme="vs-dark" value={sql} onChange={v => setSql(v ?? '')} onMount={mount} options={{ minimap: { enabled: false }, fontSize: 14, fontFamily: 'JetBrains Mono' }} />
            <button id="run" onClick={run} className="absolute bottom-3 right-4 z-10 px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5 font-semibold"><Play size={14} />Run (Ctrl+Enter)</button>
          </div>
          <div className="flex gap-1 px-3 pt-2 border-t border-slate-700">
            {(['grid', 'plan', 'chart'] as const).map(t => <button key={t} onClick={() => setTab(t)} className={`px-3 py-1 rounded-t text-sm ${tab === t ? 'bg-slate-700' : 'text-slate-400'}`}>{{ grid: 'Data Grid', plan: 'Execution Plan', chart: 'Quick Chart' }[t]}</button>)}
          </div>
          <div className="flex-1 overflow-auto p-3 bg-slate-800/40 text-sm">
            {err && <div className="text-red-400 font-mono">{err}</div>}
            {!err && !res && <div className="text-slate-400">Chạy một câu truy vấn để xem kết quả.</div>}
            {res && tab === 'grid' && <>
              <div className="flex gap-2 mb-2 items-center">
                <input value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="Tìm nhanh…" className="bg-slate-900 px-2 py-1 rounded border border-slate-600" />
                <button className={btn} onClick={exportCsv}>CSV</button>
                <button className={btn} onClick={() => navigator.clipboard.writeText(JSON.stringify(res.values.map(r => Object.fromEntries(res.columns.map((c, i) => [c, r[i]]))), null, 2))}>Copy JSON</button>
                <button className={btn} onClick={() => navigator.clipboard.writeText(`| ${res.columns.join(' | ')} |\n|${res.columns.map(() => '---').join('|')}|\n` + res.values.map(r => `| ${r.join(' | ')} |`).join('\n'))}>Copy Markdown</button>
                <span className="text-slate-400 ml-auto">{rows.length} dòng</span>
              </div>
              <table className="w-full font-mono text-xs"><thead><tr>{res.columns.map((c, i) => <th key={i} onClick={() => setSort({ c: i, d: sort?.c === i && sort.d === 1 ? -1 : 1 })} className="text-left p-1.5 border-b border-slate-600 cursor-pointer">{c}{sort?.c === i ? (sort.d === 1 ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
                <tbody>{rows.slice(page * PS, page * PS + PS).map((r, i) => <tr key={i} className="hover:bg-slate-700/40">{r.map((x, j) => <td key={j} className="p-1.5 border-b border-slate-800">{x === null ? <i className="text-slate-500">NULL</i> : String(x)}</td>)}</tr>)}</tbody></table>
              <div className="flex gap-2 mt-2 items-center"><button className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>Trước</button><span>Trang {page + 1}/{Math.max(1, Math.ceil(rows.length / PS))}</span><button className={btn} disabled={(page + 1) * PS >= rows.length} onClick={() => setPage(page + 1)}>Sau</button></div>
            </>}
            {res && tab === 'plan' && <div className="font-mono text-xs space-y-1">
              {plan.length === 0 && <div className="text-slate-400">Không có kế hoạch thực thi cho câu lệnh này.</div>}
              {plan.map((p, i) => <div key={i} className={/^SCAN/.test(p) ? 'text-red-400' : 'text-emerald-400'}>{/^SCAN/.test(p) ? '⚠ ' : '✓ '}{p}</div>)}
              {scans.length > 0 && <div className="mt-3 text-amber-300">Gợi ý index:{scans.map((p, i) => <div key={i}>{hint(p)}</div>)}</div>}
            </div>}
            {res && tab === 'chart' && (chartData.length === 0 ? <div className="text-slate-400">Cần ít nhất 1 cột chữ và 1 cột số để vẽ biểu đồ.</div> : <>
              <div className="flex gap-2 mb-2">{(['bar', 'line', 'pie'] as const).map(c => <button key={c} className={btn} onClick={() => setChart(c)}>{c}</button>)}</div>
              <div className="h-64"><ResponsiveContainer>
                {chart === 'bar' ? <BarChart data={chartData}><XAxis dataKey="name" stroke="#94a3b8" /><YAxis stroke="#94a3b8" /><Tooltip /><Bar dataKey="value" fill="#38bdf8" /></BarChart>
                  : chart === 'line' ? <LineChart data={chartData}><XAxis dataKey="name" stroke="#94a3b8" /><YAxis stroke="#94a3b8" /><Tooltip /><Line dataKey="value" stroke="#34d399" /></LineChart>
                    : <PieChart><Pie data={chartData} dataKey="value" nameKey="name" fill="#a78bfa" label /><Tooltip /></PieChart>}
              </ResponsiveContainer></div></>)}
          </div>
        </main>
      </div>
    </div>
  )
}
