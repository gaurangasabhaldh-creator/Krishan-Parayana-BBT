import { useState, useEffect } from 'react'
import { collection, getDocs, query, where, orderBy, Timestamp, collectionGroup } from 'firebase/firestore'
import { db } from '../../services/firebase'
import { fmt } from '../../utils/formatters'

/**
 * Day Book — chronological list of every voucher in the system on a chosen day.
 * Aggregates:
 *   - Sales transactions (cash / credit / gift)
 *   - Stock receivings (purchase vouchers)
 *   - Debtor ledger credits (debtor payments → receipt vouchers)
 *   - Supplier ledger credits (supplier payments → payment vouchers)
 *   - Account ledger entries (any in/out)
 */

const VOUCHER_STYLE = {
  Sales:    { color: 'text-success',  bg: 'bg-success-lt border-green-200', icon: '🧾' },
  Purchase: { color: 'text-warning',  bg: 'bg-warning-lt border-amber-200', icon: '📥' },
  Receipt:  { color: 'text-primary',  bg: 'bg-primary-lt border-border-blue', icon: '💰' },
  Payment:  { color: 'text-danger',   bg: 'bg-danger-lt border-red-200',     icon: '💸' },
  Account:  { color: 'text-ink-2',    bg: 'bg-slate-50 border-border-lt',    icon: '📋' },
}

const todayStr = () => new Date().toISOString().slice(0, 10)

export default function DayBook() {
  const [date,    setDate]    = useState(todayStr())
  const [rows,    setRows]    = useState([])
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState(null)

  const load = async (dateStr) => {
    setLoading(true); setError(null)
    try {
      const dStart = new Date(dateStr + 'T00:00:00')
      const dEnd   = new Date(dateStr + 'T23:59:59')
      const tsStart = Timestamp.fromDate(dStart)
      const tsEnd   = Timestamp.fromDate(dEnd)

      const all = []

      // 1. Sales transactions
      try {
        const snap = await getDocs(query(collection(db, 'transactions'),
          where('date', '>=', tsStart), where('date', '<=', tsEnd), orderBy('date')))
        snap.docs.forEach((d) => {
          const t = d.data()
          all.push({
            id: d.id, kind: 'Sales',
            date: t.date,
            title: `Sales — ${t.saleType || 'cash'} ${t.status === 'voided' ? '(voided)' : ''}`,
            detail: (t.items || []).map((i) => `${i.name} ×${i.qty}`).join(', '),
            amount: t.totalAmount, direction: 'in',
            ref: t.refNo || '',
            voided: t.status === 'voided',
          })
        })
      } catch (e) { console.warn('daybook sales:', e?.message) }

      // 2. Stock receivings (purchases)
      try {
        const snap = await getDocs(query(collection(db, 'receiving'),
          where('date', '>=', tsStart), where('date', '<=', tsEnd), orderBy('date')))
        snap.docs.forEach((d) => {
          const r = d.data()
          all.push({
            id: d.id, kind: 'Purchase',
            date: r.date,
            title: `Purchase — ${r.itemName} ×${r.qtyReceived}`,
            detail: r.supplier ? `Supplier: ${r.supplier}${r.invoiceRef ? ` · ${r.invoiceRef}` : ''}` : '',
            amount: r.totalCost || (r.costPerUnit || 0) * (r.qtyReceived || 0),
            direction: 'out',
            ref: r.invoiceRef || '',
          })
        })
      } catch (e) { console.warn('daybook receiving:', e?.message) }

      // 3. Debtor ledger credits (payments received) — collectionGroup query
      try {
        const snap = await getDocs(query(collectionGroup(db, 'ledger'),
          where('date', '>=', tsStart), where('date', '<=', tsEnd), orderBy('date')))
        snap.docs.forEach((d) => {
          const e = d.data()
          const parentPath = d.ref.parent.parent?.path || ''
          // Distinguish: debtors/{id}/ledger vs suppliers/{id}/ledger vs accounts/{id}/ledger
          if (parentPath.startsWith('debtors/') && e.type === 'credit') {
            all.push({
              id: d.id, kind: 'Receipt',
              date: e.date,
              title: 'Receipt — Debtor Payment',
              detail: `${e.description}${e.paymentMode ? ` · ${e.paymentMode}` : ''}`,
              amount: e.amount, direction: 'in',
              ref: e.paymentRef || '',
            })
          } else if (parentPath.startsWith('suppliers/') && e.type === 'credit') {
            all.push({
              id: d.id, kind: 'Payment',
              date: e.date,
              title: 'Payment — Supplier',
              detail: `${e.description}${e.paymentMode ? ` · ${e.paymentMode}` : ''}`,
              amount: e.amount, direction: 'out',
              ref: e.paymentRef || '',
            })
          }
          // accounts/{id}/ledger entries are skipped — they're the offsetting side
          // already represented by Sales / Receipt / Payment rows above
        })
      } catch (e) {
        // collectionGroup may need an index; show friendly note
        setError('Tip: Day Book needs a Firestore composite index on `ledger` (collection-group). It will auto-prompt in the Firebase console the first time.')
        console.warn('daybook collectionGroup:', e?.message)
      }

      // Sort chronologically
      all.sort((a, b) => {
        const ta = a.date?.toDate?.()?.getTime?.() || 0
        const tb = b.date?.toDate?.()?.getTime?.() || 0
        return ta - tb
      })
      setRows(all)
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { load(date) }, [date])

  // Summary by voucher kind
  const summary = {}
  rows.forEach((r) => {
    if (r.voided) return
    if (!summary[r.kind]) summary[r.kind] = { count: 0, in: 0, out: 0 }
    summary[r.kind].count += 1
    if (r.direction === 'in')  summary[r.kind].in  += r.amount || 0
    if (r.direction === 'out') summary[r.kind].out += r.amount || 0
  })
  const totalIn  = Object.values(summary).reduce((s, v) => s + v.in, 0)
  const totalOut = Object.values(summary).reduce((s, v) => s + v.out, 0)

  return (
    <div className="space-y-4">
      {/* Date selector */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-ink-3 text-sm font-medium">Date:</span>
        <input type="date" value={date} max={todayStr()}
          onChange={(e) => setDate(e.target.value)}
          className="input-field w-auto text-sm" />
        <button onClick={() => setDate(todayStr())}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white border-border-lt text-ink-3 hover:border-primary">
          Today
        </button>
        {loading && <div className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />}
      </div>

      {error && <div className="card border-amber-200 bg-warning-lt text-warning text-xs p-3">⚠ {error}</div>}

      {/* Summary */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {Object.entries(summary).map(([kind, v]) => {
            const style = VOUCHER_STYLE[kind] || VOUCHER_STYLE.Account
            return (
              <div key={kind} className={`rounded-xl border p-2.5 ${style.bg}`}>
                <p className="text-ink-3 text-xs">{style.icon} {kind}</p>
                <p className={`font-bold text-sm ${style.color}`}>
                  {v.in > 0 ? `+${fmt.currency(v.in)}` : `-${fmt.currency(v.out)}`}
                </p>
                <p className="text-ink-4 text-xs">{v.count} voucher{v.count > 1 ? 's' : ''}</p>
              </div>
            )
          })}
          <div className="rounded-xl border border-border-lt bg-white p-2.5">
            <p className="text-ink-3 text-xs">Net</p>
            <p className={`font-bold text-sm ${totalIn - totalOut >= 0 ? 'text-success' : 'text-danger'}`}>
              {fmt.currency(totalIn - totalOut)}
            </p>
            <p className="text-ink-4 text-xs">In − Out</p>
          </div>
        </div>
      )}

      {/* Voucher list */}
      {!loading && rows.length === 0 ? (
        <div className="card text-center py-14 border-dashed">
          <p className="text-3xl mb-2">📓</p>
          <p className="text-ink-3 text-sm">No vouchers on this date.</p>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-border-lt flex items-center justify-between">
            <h4 className="text-xs font-semibold text-ink-3 uppercase tracking-wide">{rows.length} vouchers</h4>
            <span className="text-ink-4 text-xs">Chronological</span>
          </div>
          {rows.map((r, idx) => {
            const style = VOUCHER_STYLE[r.kind] || VOUCHER_STYLE.Account
            return (
              <div key={r.kind + r.id + idx}
                className={`flex items-start gap-3 px-4 py-3 border-b border-border-lt last:border-0 hover:bg-slate-50 ${r.voided ? 'opacity-50' : ''}`}>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 ${style.bg}`}>
                  {style.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`badge text-xs font-semibold ${style.bg} ${style.color}`}>{r.kind}</span>
                    <span className="text-ink font-semibold text-sm">{r.title}</span>
                    {r.voided && <span className="badge badge-red text-xs">Voided</span>}
                  </div>
                  {r.detail && <p className="text-ink-3 text-xs mt-0.5 truncate">{r.detail}</p>}
                  <p className="text-ink-4 text-xs mt-0.5">
                    {fmt.dateTime(r.date)}
                    {r.ref && <span className="ml-2">Ref: {r.ref}</span>}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`font-bold text-sm ${r.direction === 'in' ? 'text-success' : 'text-danger'} ${r.voided ? 'line-through' : ''}`}>
                    {r.direction === 'in' ? '+' : '−'}{fmt.currency(r.amount || 0)}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
