import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { supplierService } from '../../services/supplierService'
import { useFirestoreSubscription } from '../../hooks/useFirestore'
import { fmt } from '../../utils/formatters'
import { PageLoader } from '../common/LoadingSpinner'
import FirestoreRulesAlert from '../common/FirestoreRulesAlert'
import AddSupplierModal from './AddSupplierModal'
import SupplierProfilePanel from './SupplierProfilePanel'

// Effective status from balance — same pattern as DebtorsTab
function effectiveStatus(supplier) {
  const bal = supplier.currentBalance || 0
  if (bal < 0) return 'advance'   // we paid more than purchased — supplier owes us
  if (bal === 0) return 'settled'
  return 'active'                  // we owe the supplier
}

const STATUS_BADGE = {
  active:  'badge-red',
  settled: 'badge-green',
  advance: 'badge-amber',
}

function SupplierCard({ supplier, onView }) {
  const balance  = supplier.currentBalance || 0
  const status   = effectiveStatus(supplier)
  const initials = supplier.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()

  return (
    <div onClick={onView} className="card-hover active:scale-[0.99] group cursor-pointer">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center shrink-0 shadow-sm">
          <span className="font-body text-white text-sm font-bold">{initials}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-ink font-bold text-sm">{supplier.name}</span>
            <span className={`badge text-xs ${STATUS_BADGE[status]}`}>{status}</span>
          </div>

          {supplier.phone && (
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-ink-4 text-xs">📞</span>
              <span className="text-ink-2 text-xs font-medium">{fmt.phone(supplier.phone)}</span>
            </div>
          )}

          {supplier.gstin && (
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-ink-4 text-xs">🏢</span>
              <span className="text-ink-2 text-xs font-mono">{supplier.gstin}</span>
            </div>
          )}

          {supplier.address && (
            <p className="text-ink-4 text-xs mt-0.5 truncate">📍 {supplier.address}</p>
          )}
        </div>

        <div className="text-right shrink-0">
          <p className={`font-bold text-base leading-tight
            ${balance > 0 ? 'text-danger' : balance < 0 ? 'text-success' : 'text-ink-3'}`}>
            {fmt.currency(Math.abs(balance))}
          </p>
          <p className="text-ink-4 text-xs">
            {balance > 0 ? 'payable' : balance < 0 ? 'advance' : 'settled'}
          </p>
        </div>
      </div>

      <div className="flex gap-2 mt-3 pt-2.5 border-t border-border-lt">
        <button onClick={(e) => { e.stopPropagation(); if (supplier.phone) window.open(`tel:${supplier.phone}`) }}
          disabled={!supplier.phone}
          className="flex-1 btn-secondary text-xs py-1.5 h-8 min-h-0 gap-1 disabled:opacity-40">📞 Call</button>
        <button onClick={onView} className="flex-1 btn-primary text-xs py-1.5 h-8 min-h-0 gap-1">View →</button>
      </div>
    </div>
  )
}

export default function SuppliersTab() {
  const { isSuperAdmin } = useAuth()
  const { showToast } = useApp()
  const [search,       setSearch]       = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sort,         setSort]         = useState('balance')
  const [selected,     setSelected]     = useState(null)
  const [showAdd,      setShowAdd]      = useState(false)

  const { data: suppliers, loading, error } = useFirestoreSubscription(
    (cb, e) => supplierService.subscribe(cb, e)
  )

  if (loading) return <PageLoader />

  let filtered = suppliers.filter((s) => {
    const q = search.toLowerCase()
    const matchesSearch = !search
      || s.name.toLowerCase().includes(q)
      || s.phone?.includes(search.replace(/\D/g, ''))
      || s.gstin?.toLowerCase().includes(q)
    const matchesStatus = statusFilter === 'all' || effectiveStatus(s) === statusFilter
    return matchesSearch && matchesStatus
  })
  if      (sort === 'balance') filtered.sort((a, b) => (b.currentBalance||0) - (a.currentBalance||0))
  else if (sort === 'name')    filtered.sort((a, b) => a.name.localeCompare(b.name))

  const totalPayable = suppliers.filter((s) => (s.currentBalance||0) > 0)
    .reduce((s, x) => s + (x.currentBalance||0), 0)
  const totalAdvance = suppliers.filter((s) => (s.currentBalance||0) < 0)
    .reduce((s, x) => s + Math.abs(x.currentBalance||0), 0)
  const activeCount  = suppliers.filter((s) => effectiveStatus(s) === 'active').length

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4">
      <FirestoreRulesAlert error={error} />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="page-title text-lg">Suppliers</h2>
          <p className="text-ink-3 text-xs mt-0.5">
            {activeCount} active · {fmt.currency(totalPayable)} payable
            {totalAdvance > 0 && ` · ${fmt.currency(totalAdvance)} advance`}
          </p>
        </div>
        {isSuperAdmin && (
          <button onClick={() => setShowAdd(true)} className="btn-primary text-sm px-4">
            + Add Supplier
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card bg-amber-50 border-amber-200 text-center">
          <p className="text-ink-3 text-xs font-medium">Active</p>
          <p className="font-bold text-amber-700 text-xl">{activeCount}</p>
        </div>
        <div className="card border-red-200 text-center">
          <p className="text-ink-3 text-xs font-medium">Total Payable</p>
          <p className="font-bold text-danger text-lg">{fmt.currency(totalPayable)}</p>
        </div>
        <div className="card text-center">
          <p className="text-ink-3 text-xs font-medium">Total Suppliers</p>
          <p className="font-bold text-ink text-xl">{suppliers.length}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-4 text-sm">🔍</span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} className="input-field pl-9"
            placeholder="Search by name, phone, GSTIN…" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {['all', 'active', 'settled', 'advance'].map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all capitalize
                ${statusFilter === s ? 'bg-primary text-white border-primary' : 'bg-white border-border-lt text-ink-3 hover:border-border-blue'}`}>
              {s}
            </button>
          ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="select-field w-auto text-xs">
          <option value="balance">↓ Balance</option>
          <option value="name">A–Z Name</option>
        </select>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="card text-center py-14 border-dashed">
          <p className="text-4xl mb-3">🏷️</p>
          <p className="text-ink-3 text-sm mb-4">
            {suppliers.length === 0 ? 'No suppliers yet.' : 'No suppliers match filter.'}
          </p>
          {suppliers.length === 0 && isSuperAdmin && (
            <button onClick={() => setShowAdd(true)} className="btn-primary text-sm inline-flex">
              Add First Supplier
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((s) => (
            <SupplierCard key={s.id} supplier={s} onView={() => setSelected(s)} />
          ))}
        </div>
      )}

      <AddSupplierModal isOpen={showAdd} onClose={() => setShowAdd(false)} />
      {selected && <SupplierProfilePanel supplier={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
