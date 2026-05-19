import { useState, useEffect } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { supplierService } from '../../services/supplierService'
import { fmt } from '../../utils/formatters'
import PaySupplierModal from './PaySupplierModal'
import AddSupplierModal from './AddSupplierModal'

/* ── Ledger entry row ──────────────────────────────────────────── */
function LedgerEntry({ entry }) {
  // For suppliers: debit/opening = we owe more (Cr in their books, "+")
  //                credit/write-off = we paid / discount (Dr in their books, "-")
  const isPayable = entry.type === 'debit' || entry.type === 'opening'
  const typeColor = {
    debit:     'text-danger',
    opening:   'text-warning',
    credit:    'text-success',
    'write-off': 'text-ink-3',
  }
  const typeLabel = {
    debit:    'Purchase',
    opening:  'Opening',
    credit:   'Payment',
    'write-off': 'Write-off',
  }

  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border-lt last:border-0">
      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${isPayable ? 'bg-danger' : 'bg-success'}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="badge text-xs badge-gray">{typeLabel[entry.type] || entry.type}</span>
          {entry.paymentMode && <span className="text-ink-4 text-xs">via {entry.paymentMode}</span>}
        </div>
        <p className="text-ink text-xs font-body mt-0.5">{entry.description}</p>
        <p className="text-ink-4 text-xs">{fmt.dateTime(entry.date)}</p>
      </div>
      <div className="text-right shrink-0">
        <p className={`font-semibold text-sm ${typeColor[entry.type] || 'text-ink'}`}>
          {isPayable ? '+' : '−'}{fmt.currency(entry.amount)}
        </p>
        <p className="text-ink-4 text-xs">Bal: {fmt.currency(entry.runningBalance || 0)}</p>
      </div>
    </div>
  )
}

/* ── Main panel ─────────────────────────────────────────────────── */
export default function SupplierProfilePanel({ supplier, onClose }) {
  const { isSuperAdmin } = useAuth()
  const { showToast } = useApp()
  const [ledger,        setLedger]        = useState([])
  const [section,       setSection]       = useState('ledger')
  const [showPay,       setShowPay]       = useState(false)
  const [showEdit,      setShowEdit]      = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!supplier) return
    return supplierService.subscribeLedger(supplier.id, setLedger)
  }, [supplier?.id])

  if (!supplier) return null

  const balance  = supplier.currentBalance || 0
  const initials = supplier.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()

  const status = balance > 0 ? 'active' : balance < 0 ? 'advance' : 'settled'
  const STATUS_CLR = { active: 'badge-red', settled: 'badge-green', advance: 'badge-amber' }

  // Totals
  const totalPurchases = ledger.filter((e) => e.type === 'debit').reduce((s, e) => s + (e.amount || 0), 0)
  const totalPaid      = ledger.filter((e) => e.type === 'credit').reduce((s, e) => s + (e.amount || 0), 0)

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end">
        <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />

        <div className="relative w-full max-w-md h-full bg-white border-l border-border-lt shadow-modal flex flex-col animate-slide-in">

          {/* Panel header */}
          <div className="bg-gradient-to-br from-amber-600 to-amber-800 px-4 pt-4 pb-3 shrink-0">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-white/20 border-2 border-white/40 flex items-center justify-center shrink-0">
                  <span className="font-display text-white font-bold text-sm">{initials}</span>
                </div>
                <div>
                  <h3 className="font-display text-white font-bold text-sm">{supplier.name}</h3>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {supplier.gstin && (
                      <span className="text-white/80 text-xs bg-white/15 px-2 py-0.5 rounded-pill font-mono">
                        {supplier.gstin}
                      </span>
                    )}
                    <span className={`badge text-xs ${STATUS_CLR[status]}`} style={{ display: 'inline-block' }}>
                      {status}
                    </span>
                  </div>
                </div>
              </div>
              <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center text-sm font-bold">✕</button>
            </div>

            {/* Phone / address row */}
            {(supplier.phone || supplier.address) && (
              <div className="bg-white/10 rounded-xl px-3 py-2.5 space-y-1.5 mb-2.5">
                {supplier.phone && (
                  <div className="flex items-center gap-3">
                    <button onClick={() => window.open(`tel:${supplier.phone}`)}
                      className="w-8 h-8 rounded-full bg-white/20 hover:bg-green-400/40 flex items-center justify-center text-sm transition-all">📞</button>
                    <p className="text-white font-semibold text-sm">{fmt.phone(supplier.phone)}</p>
                  </div>
                )}
                {supplier.address && (
                  <p className="text-white/70 text-xs">📍 {supplier.address}</p>
                )}
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => setShowPay(true)} disabled={!isSuperAdmin}
                className="flex-1 bg-white text-amber-700 text-xs font-semibold py-2 rounded-lg hover:bg-white/90 transition-all disabled:opacity-50">
                💰 Pay
              </button>
              <button onClick={() => setShowEdit(true)}
                className="flex-1 bg-white/20 hover:bg-white/30 text-white text-xs font-semibold py-2 rounded-lg transition-all">
                ✏ Edit
              </button>
              {isSuperAdmin && (
                <button onClick={() => setConfirmDelete(true)}
                  className="bg-red-500/30 hover:bg-red-500/50 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-all">
                  🗑
                </button>
              )}
            </div>

            {/* Balance bar */}
            <div className="mt-2.5 bg-white/10 rounded-xl px-3 py-2 flex items-center justify-between">
              <div>
                <p className="text-white/60 text-xs">{balance >= 0 ? 'Payable' : 'Advance'}</p>
                <p className={`font-bold text-lg ${balance > 0 ? 'text-red-200' : 'text-green-200'}`}>
                  {fmt.currency(Math.abs(balance))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-white/60 text-xs">Last txn</p>
                <p className="text-white text-xs font-medium">{fmt.date(supplier.lastTransactionDate) || '—'}</p>
              </div>
            </div>
          </div>

          {/* Section tabs */}
          <div className="flex border-b border-border-lt bg-white shrink-0">
            {[
              { id: 'ledger', label: `Ledger (${ledger.length})` },
              { id: 'info',   label: 'Info' },
            ].map(({ id, label }) => (
              <button key={id} onClick={() => setSection(id)}
                className={`flex-1 py-2.5 text-xs font-body font-semibold border-b-2 transition-all
                  ${section === id ? 'border-amber-600 text-amber-700' : 'border-transparent text-ink-3 hover:text-ink'}`}>
                {label}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto bg-panel-bg">
            {section === 'ledger' && (
              <div className="p-4">
                {ledger.length === 0 ? (
                  <div className="text-center py-10">
                    <p className="text-3xl mb-2">📒</p>
                    <p className="text-ink-3 text-sm">No transactions yet</p>
                  </div>
                ) : (
                  <div className="card">
                    {[...ledger].reverse().map((e) => <LedgerEntry key={e.id} entry={e} />)}
                  </div>
                )}
              </div>
            )}

            {section === 'info' && (
              <div className="p-4 space-y-3">
                <div className="card">
                  <h4 className="font-semibold text-ink-2 text-sm mb-3">🏷️ Supplier Info</h4>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-ink-3">Name</dt><dd className="text-ink font-medium">{supplier.name}</dd></div>
                    {supplier.phone   && <div className="flex justify-between"><dt className="text-ink-3">Phone</dt><dd className="text-ink font-medium">{fmt.phone(supplier.phone)}</dd></div>}
                    {supplier.gstin   && <div className="flex justify-between"><dt className="text-ink-3">GSTIN</dt><dd className="text-ink font-mono">{supplier.gstin}</dd></div>}
                    {supplier.address && <div><dt className="text-ink-3 block mb-0.5">Address</dt><dd className="text-ink">{supplier.address}</dd></div>}
                    {supplier.notes   && <div><dt className="text-ink-3 block mb-0.5">Notes</dt><dd className="text-ink">{supplier.notes}</dd></div>}
                    <div className="flex justify-between"><dt className="text-ink-3">Added</dt><dd className="text-ink">{fmt.date(supplier.createdAt)}</dd></div>
                  </dl>
                </div>

                <div className="card bg-amber-50 border-amber-200">
                  <h4 className="font-semibold text-amber-800 text-sm mb-3">📊 Summary</h4>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-ink-3">Opening Balance</dt>
                      <dd className="text-ink font-medium">{fmt.currency(supplier.openingBalance || 0)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-3">Total Purchases</dt>
                      <dd className="text-danger font-semibold">+{fmt.currency(totalPurchases)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-3">Total Paid</dt>
                      <dd className="text-success font-semibold">−{fmt.currency(totalPaid)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-amber-200 pt-2">
                      <dt className="text-ink font-bold">Current Balance</dt>
                      <dd className={`font-bold ${balance > 0 ? 'text-danger' : balance < 0 ? 'text-success' : 'text-ink'}`}>
                        {fmt.currency(Math.abs(balance))}
                        {balance < 0 && <span className="text-xs font-normal ml-1">(advance)</span>}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-modals */}
      <PaySupplierModal isOpen={showPay} onClose={() => setShowPay(false)} supplier={supplier} />
      <AddSupplierModal isOpen={showEdit} onClose={() => setShowEdit(false)} editSupplier={supplier} />

      {/* Delete confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-sm">
          <div className="bg-white rounded-modal shadow-modal border border-border-lt p-6 w-full max-w-sm animate-slide-up">
            <h3 className="font-semibold text-ink text-base mb-1">Delete {supplier.name}?</h3>
            <p className="text-ink-3 text-sm mb-1">This removes the supplier profile permanently.</p>
            <p className="text-ink-4 text-xs mb-4">Ledger history will also be deleted. Stock In records that referenced this supplier will remain (with name only).</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={async () => {
                try { await supplierService.delete(supplier.id); showToast('Supplier deleted', 'success'); onClose() }
                catch (err) { showToast(err.message, 'error') }
              }} className="btn-danger flex-1">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
