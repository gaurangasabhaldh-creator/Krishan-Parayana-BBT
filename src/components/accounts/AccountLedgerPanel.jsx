import { useState, useEffect } from 'react'
import { accountService } from '../../services/accountService'
import { fmt } from '../../utils/formatters'

function LedgerRow({ entry }) {
  const isIn = entry.direction === 'in'
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border-lt last:border-0">
      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${isIn ? 'bg-success' : 'bg-danger'}`} />
      <div className="flex-1 min-w-0">
        <p className="text-ink text-xs font-body">{entry.description}</p>
        <p className="text-ink-4 text-xs">
          {fmt.dateTime(entry.date)}
          {entry.paymentMode && <span className="ml-2 badge badge-gray text-xs">{entry.paymentMode}</span>}
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className={`font-semibold text-sm ${isIn ? 'text-success' : 'text-danger'}`}>
          {isIn ? '+' : '−'}{fmt.currency(entry.amount)}
        </p>
        <p className="text-ink-4 text-xs">Bal: {fmt.currency(entry.runningBalance)}</p>
      </div>
    </div>
  )
}

const PRESETS = [
  { id: 'all',    label: 'All time' },
  { id: 'today',  label: 'Today'    },
  { id: 'week',   label: 'This Week' },
  { id: 'month',  label: 'This Month' },
]

export default function AccountLedgerPanel({ account, onClose }) {
  const [ledger, setLedger] = useState([])
  const [period, setPeriod] = useState('all')

  useEffect(() => {
    if (!account) return
    const unsub = accountService.subscribeLedger(account.id, setLedger)
    return () => unsub()
  }, [account?.id])

  if (!account) return null

  // Period filter
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const weekStart = today - now.getDay() * 86400000
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()

  const inRange = (e) => {
    if (period === 'all') return true
    const t = e.date?.toDate?.()?.getTime?.()
    if (!t) return false
    if (period === 'today') return t >= today
    if (period === 'week')  return t >= weekStart
    if (period === 'month') return t >= monthStart
    return true
  }

  const filtered = ledger.filter(inRange)
  const totalIn  = filtered.filter((e) => e.direction === 'in').reduce((s, e) => s + (e.amount || 0), 0)
  const totalOut = filtered.filter((e) => e.direction === 'out').reduce((s, e) => s + (e.amount || 0), 0)
  const balance  = account.currentBalance || 0

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-md h-full bg-white border-l border-border-lt shadow-modal flex flex-col animate-slide-in">

        {/* Header */}
        <div className="bg-gradient-to-br from-primary to-primary-dk px-4 pt-4 pb-3 shrink-0">
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-white/20 border-2 border-white/40 flex items-center justify-center shrink-0 text-2xl">
                {account.icon || '💰'}
              </div>
              <div>
                <h3 className="font-display text-white font-bold text-base">{account.name}</h3>
                <p className="text-white/70 text-xs capitalize">{account.type} account</p>
              </div>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center text-sm font-bold">✕</button>
          </div>

          {/* Balance card */}
          <div className="bg-white/10 rounded-xl px-3 py-2.5">
            <p className="text-white/60 text-xs">Current Balance</p>
            <p className={`font-bold text-2xl ${balance >= 0 ? 'text-green-200' : 'text-red-200'}`}>
              {fmt.currency(Math.abs(balance))}
              {balance < 0 && <span className="text-xs font-normal ml-2">(overdrawn)</span>}
            </p>
          </div>
        </div>

        {/* Filters & summary */}
        <div className="p-3 border-b border-border-lt bg-white shrink-0 space-y-2">
          <div className="flex gap-1.5 flex-wrap">
            {PRESETS.map((p) => (
              <button key={p.id} onClick={() => setPeriod(p.id)}
                className={`px-3 py-1 rounded-pill text-xs font-semibold border transition-all
                  ${period === p.id ? 'bg-primary text-white border-primary' : 'bg-white border-border-lt text-ink-3 hover:border-primary'}`}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-success-lt border border-green-200 p-2">
              <p className="text-ink-3 text-xs">In</p>
              <p className="text-success font-bold text-sm">{fmt.currency(totalIn)}</p>
            </div>
            <div className="rounded-lg bg-danger-lt border border-red-200 p-2">
              <p className="text-ink-3 text-xs">Out</p>
              <p className="text-danger font-bold text-sm">{fmt.currency(totalOut)}</p>
            </div>
            <div className="rounded-lg border border-border-lt p-2">
              <p className="text-ink-3 text-xs">Net</p>
              <p className={`font-bold text-sm ${totalIn - totalOut >= 0 ? 'text-success' : 'text-danger'}`}>
                {fmt.currency(totalIn - totalOut)}
              </p>
            </div>
          </div>
        </div>

        {/* Ledger */}
        <div className="flex-1 overflow-y-auto bg-panel-bg p-3">
          {filtered.length === 0 ? (
            <div className="text-center py-14">
              <p className="text-3xl mb-2">📋</p>
              <p className="text-ink-3 text-sm">No entries in this period</p>
            </div>
          ) : (
            <div className="card">
              {[...filtered].reverse().map((e) => <LedgerRow key={e.id} entry={e} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
