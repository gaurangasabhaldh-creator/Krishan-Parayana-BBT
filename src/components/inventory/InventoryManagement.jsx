import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { inventoryService, ALL_CATEGORIES, CATEGORIES } from '../../services/inventoryService'
import { receivingService } from '../../services/receivingService'
import { supplierService } from '../../services/supplierService'
import { auditService } from '../../services/auditService'
import { useFirestoreSubscription } from '../../hooks/useFirestore'
import { fmt } from '../../utils/formatters'
import { PageLoader } from '../common/LoadingSpinner'
import FirestoreRulesAlert from '../common/FirestoreRulesAlert'
import Modal from '../common/Modal'
import AddItemModal from './AddItemModal'

/* ─── Price Edit Panel ───────────────────────────────────────────── */
function PriceEditPanel({ item, onClose, onFullEdit }) {
  const { user } = useAuth()
  const { showToast } = useApp()
  const [selling,  setSelling]  = useState(item.sellingPrice || '')
  const [cost,     setCost]     = useState(item.costPrice    || '')
  const [reason,   setReason]   = useState('')
  const [loading,  setLoading]  = useState(false)
  const [history,  setHistory]  = useState([])

  useEffect(() => {
    const unsub = auditService.subscribePriceHistoryForItem(item.id, setHistory)
    return () => unsub()
  }, [item.id])

  const margin = selling && cost ? Math.round(((Number(selling) - Number(cost)) / Number(selling)) * 100) : null

  const handleSave = async () => {
    if (!selling || Number(selling) <= 0) { showToast('Selling price must be > 0', 'error'); return }
    if (reason.trim().length < 10) { showToast('Reason must be at least 10 characters', 'error'); return }
    setLoading(true)
    try {
      await inventoryService.update(item.id, { sellingPrice: Number(selling), costPrice: Number(cost || 0) })
      await auditService.logPriceChange(item.id, item.name, item.sellingPrice, Number(selling), reason, user.uid)
      showToast('Price updated', 'success')
      setReason('')
    } catch (err) { showToast(err.message, 'error') }
    finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm h-full bg-white border-l border-border-lt shadow-modal flex flex-col animate-slide-in">

        {/* Header */}
        <div className="bg-gradient-to-br from-primary to-primary-dk px-4 py-4 shrink-0">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-display text-white font-bold text-sm leading-tight">{item.name}</h3>
              {item.subVariant && <p className="text-white/70 text-xs mt-0.5">{item.subVariant}</p>}
              <div className="flex items-center gap-2 mt-2">
                <span className="text-white/60 text-xs">Current MRP:</span>
                <span className="text-white font-bold">{fmt.currency(item.sellingPrice)}</span>
              </div>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center text-sm font-bold">✕</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-panel-bg">
          {/* Price editor */}
          <div className="p-4 space-y-3">
            <h4 className="font-body font-semibold text-ink text-sm flex items-center gap-2">₹ Update Price</h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Selling Price (₹) *</label>
                <input type="number" value={selling} onChange={(e) => setSelling(e.target.value)} onFocus={(e) => e.target.select()} className="input-field" min={0.01} />
              </div>
              <div>
                <label className="label">Cost Price (₹)</label>
                <input type="number" value={cost} onChange={(e) => setCost(e.target.value)} onFocus={(e) => e.target.select()} className="input-field" min={0} />
              </div>
            </div>
            {margin !== null && (
              <p className={`text-xs font-medium ${margin < 0 ? 'text-danger' : margin < 20 ? 'text-warning' : 'text-success'}`}>
                Margin: {margin}%
              </p>
            )}
            <div>
              <label className="label">Reason for change * (min 10 chars)</label>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="input-field resize-none text-sm" rows={2} placeholder="e.g. New supplier rate, Festival discount…" />
            </div>
            <button onClick={handleSave} disabled={loading} className="btn-primary w-full">
              {loading ? 'Saving…' : 'Update Price'}
            </button>
          </div>

          {/* Price history */}
          <div className="px-4 pb-4 space-y-2">
            <h4 className="font-body font-semibold text-ink text-sm flex items-center gap-2 border-t border-border-lt pt-4">
              🕐 Price History
            </h4>
            {history.length === 0 ? (
              <p className="text-ink-4 text-xs text-center py-4">No price changes recorded yet</p>
            ) : (
              history.map((entry) => (
                <div key={entry.id} className="card p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-ink-3 text-sm font-medium">{fmt.currency(entry.oldPrice)}</span>
                      <span className="text-ink-4 text-xs">→</span>
                      <span className="font-bold text-primary text-sm">{fmt.currency(entry.newPrice)}</span>
                      <span className={`badge text-xs ${entry.newPrice > entry.oldPrice ? 'badge-red' : 'badge-green'}`}>
                        {entry.newPrice > entry.oldPrice ? '↑' : '↓'}{Math.round(Math.abs(entry.newPrice - entry.oldPrice) / (entry.oldPrice || 1) * 100)}%
                      </span>
                    </div>
                  </div>
                  <p className="text-ink-3 text-xs italic">"{entry.reason}"</p>
                  <p className="text-ink-4 text-xs">{fmt.dateTime(entry.timestamp)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─── Sub-tab constants ──────────────────────────────────────────── */
const SUB_TABS = [
  { id: 'catalog',    label: 'Catalog',      icon: '📋' },
  { id: 'stockin',    label: 'Stock In',     icon: '📥' },
  { id: 'audit',      label: 'Audit',        icon: '🔍' },
  { id: 'valuation',  label: 'Valuation',    icon: '💰' },
]

const CAT_GROUPS = {
  All:         null,
  Apparel:     CATEGORIES.APPAREL,
  Accessories: CATEGORIES.ACCESSORIES,
  Books:       CATEGORIES.BOOKS,
  Other:       [],
}

/* ─── Catalog sub-tab ────────────────────────────────────────────── */
const GROUP_META = {
  apparel:     { label: 'Apparel',     icon: '👘', iconBg: 'bg-blue-100',   border: 'border-blue-200',   bg: 'bg-blue-50',   textColor: 'text-blue-700'   },
  accessories: { label: 'Accessories', icon: '📿', iconBg: 'bg-sky-100',    border: 'border-sky-200',    bg: 'bg-sky-50',    textColor: 'text-sky-700'    },
  books:       { label: 'Books',       icon: '📚', iconBg: 'bg-violet-100', border: 'border-violet-200', bg: 'bg-violet-50', textColor: 'text-violet-700' },
  other:       { label: 'Other',       icon: '📦', iconBg: 'bg-slate-100',  border: 'border-slate-200',  bg: 'bg-slate-50',  textColor: 'text-slate-600'  },
}

function CatalogTab({ items, isSuperAdmin, onAdjust }) {
  const { showToast } = useApp()
  const [selGroup,    setSelGroup]    = useState(null)  // 'apparel' | 'accessories' | 'books' | 'other'
  const [selPG,       setSelPG]       = useState(null)  // productGroup name
  const [sort,        setSort]        = useState('name')
  const [stockFilter, setStockFilter] = useState(null)  // 'low' | 'out' | null
  const [showAdd,     setShowAdd]     = useState(false)
  const [editItem,    setEditItem]    = useState(null)
  const [priceItem,   setPriceItem]   = useState(null)
  const [confirmDel,  setConfirmDel]  = useState(null)

  const resolveGroup = (i) => i.group === 'stationery' ? 'accessories' : (i.group || 'other')
  const visible      = items.filter(i => i.status !== 'inactive' || isSuperAdmin)
  const groupScoped  = selGroup ? visible.filter(i => resolveGroup(i) === selGroup) : visible
  const pgScoped     = selPG    ? groupScoped.filter(i => (i.productGroup || i.name) === selPG) : groupScoped

  const statsBase   = pgScoped
  const activeStats = statsBase.filter(i => i.status === 'active')
  const lowStock    = activeStats.filter(i => i.qty > 0 && i.qty <= (i.lowStockThreshold || 5))
  const outStock    = activeStats.filter(i => i.qty === 0)
  const totalMRP    = activeStats.reduce((s, i) => s + i.qty * (i.sellingPrice || 0), 0)

  const handleDelete = async (item) => {
    try { await inventoryService.delete(item.id); showToast(`${item.name} deleted`, 'success'); setConfirmDel(null) }
    catch (err) { showToast(err.message, 'error') }
  }
  const handleToggleActive = async (item) => {
    const next = item.status === 'active' ? 'inactive' : 'active'
    try { await inventoryService.setStatus(item.id, next); showToast(`${item.name} marked ${next}`, 'success') }
    catch (err) { showToast(err.message, 'error') }
  }

  const SORT_FNS = {
    name:       (a, b) => a.name.localeCompare(b.name),
    qty_desc:   (a, b) => b.qty - a.qty,
    qty_asc:    (a, b) => a.qty - b.qty,
    value_desc: (a, b) => (b.qty*(b.sellingPrice||0)) - (a.qty*(a.sellingPrice||0)),
    price_desc: (a, b) => (b.sellingPrice||0) - (a.sellingPrice||0),
  }

  // navStack holds the state to restore on each back-press (ref so popstate always reads fresh value)
  const navStack = useRef([])

  const goGroup = (g) => {
    history.pushState(null, '')
    navStack.current.push({ group: null, pg: null })
    setSelGroup(g); setSelPG(null); setStockFilter(null)
  }
  const goPG = (pg) => {
    history.pushState(null, '')
    navStack.current.push({ group: selGroup, pg: null })
    setSelPG(pg); setStockFilter(null)
  }
  const goBack = (targetLevel) => {
    const currentLevel = selPG ? 2 : selGroup ? 1 : 0
    const steps = currentLevel - targetLevel
    if (steps > 0) history.go(-steps) // popstate handler will restore state
  }

  useEffect(() => {
    const onPop = () => {
      const prev = navStack.current.pop()
      if (prev !== undefined) {
        setSelGroup(prev.group)
        setSelPG(prev.pg)
        setStockFilter(null)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const meta = selGroup ? GROUP_META[selGroup] : null

  // ── Shared: stats strip ───────────────────────────────────────────
  const StatsStrip = (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="card bg-primary-lt border-border-blue text-center">
        <p className="text-ink-3 text-xs font-medium">Total SKUs</p>
        <p className="font-bold text-primary text-2xl">{activeStats.length}</p>
      </div>
      <div onClick={() => setStockFilter(stockFilter === 'low' ? null : 'low')}
        className={`card border-amber-200 bg-warning-lt text-center cursor-pointer transition-all hover:shadow-card-hover
          ${stockFilter === 'low' ? 'ring-2 ring-amber-400' : ''}`}>
        <p className="text-ink-3 text-xs font-medium">Low Stock</p>
        <p className="font-bold text-warning text-2xl">{lowStock.length}</p>
        {stockFilter === 'low' && <p className="text-amber-600 text-xs font-semibold mt-1">Showing ✕</p>}
      </div>
      <div onClick={() => setStockFilter(stockFilter === 'out' ? null : 'out')}
        className={`card border-red-200 bg-danger-lt text-center cursor-pointer transition-all hover:shadow-card-hover
          ${stockFilter === 'out' ? 'ring-2 ring-red-400' : ''}`}>
        <p className="text-ink-3 text-xs font-medium">Out of Stock</p>
        <p className="font-bold text-danger text-2xl">{outStock.length}</p>
        {stockFilter === 'out' && <p className="text-red-600 text-xs font-semibold mt-1">Showing ✕</p>}
      </div>
      <div className="card text-center">
        <p className="text-ink-3 text-xs font-medium">Stock Value (MRP)</p>
        <p className="font-bold text-ink text-lg">{fmt.currency(totalMRP)}</p>
      </div>
    </div>
  )

  // ── Shared: breadcrumb ────────────────────────────────────────────
  const Breadcrumb = (selGroup || selPG) && (
    <nav className="flex items-center gap-1.5 text-sm flex-wrap">
      <button onClick={() => goBack(0)} className="text-primary hover:underline font-medium">All Categories</button>
      {selGroup && <>
        <span className="text-ink-4">›</span>
        <button onClick={() => goBack(1)}
          className={`flex items-center gap-1 ${selPG ? 'text-primary hover:underline' : 'text-ink font-semibold'}`}>
          {meta.icon} {meta.label}
        </button>
      </>}
      {selPG && <>
        <span className="text-ink-4">›</span>
        <span className="text-ink font-semibold">{selPG}</span>
      </>}
    </nav>
  )

  // ── Shared: modals ────────────────────────────────────────────────
  const Modals = (
    <>
      <AddItemModal isOpen={showAdd || !!editItem} onClose={() => { setShowAdd(false); setEditItem(null) }} editItem={editItem} />
      {priceItem && <PriceEditPanel item={priceItem} onClose={() => setPriceItem(null)} onFullEdit={() => { setEditItem(priceItem); setPriceItem(null) }} />}
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
          <div className="bg-white rounded-modal shadow-modal border border-border-lt p-6 w-full max-w-sm animate-slide-up">
            <h3 className="font-semibold text-ink text-base mb-1">Delete "{confirmDel.name}"?</h3>
            <p className="text-ink-3 text-sm mb-4">This removes it from inventory permanently.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDel(null)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={() => handleDelete(confirmDel)} className="btn-danger flex-1">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  )

  // ── Level 0: Category group cards ─────────────────────────────────
  if (!selGroup) {
    return (
      <div className="space-y-4">
        {StatsStrip}
        {isSuperAdmin && (
          <div className="flex justify-end">
            <button onClick={() => setShowAdd(true)} className="btn-primary text-sm px-4">+ Add Product</button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          {['apparel','accessories','books','other'].map(g => {
            const m      = GROUP_META[g]
            const gItems = visible.filter(i => resolveGroup(i) === g)
            if (!gItems.length) return null
            return (
              <div key={g} onClick={() => goGroup(g)}
                className={`card cursor-pointer hover:shadow-card-hover transition-all ${m.bg} ${m.border} active:scale-95 flex flex-col items-center justify-center py-4 gap-2`}>
                <div className={`w-10 h-10 rounded-xl ${m.iconBg} flex items-center justify-center text-2xl`}>
                  {m.icon}
                </div>
                <p className={`font-bold text-sm font-body ${m.textColor}`}>{m.label}</p>
              </div>
            )
          })}
        </div>
        {Modals}
      </div>
    )
  }

  // ── Level 1: Product group cards within a category ─────────────────
  if (!selPG) {
    const pgNames = [...new Set(groupScoped.map(i => i.productGroup || i.name))].sort()
    const filteredPGNames = pgNames.filter(pg => {
      if (!stockFilter) return true
      const pgActive = groupScoped.filter(i => (i.productGroup || i.name) === pg && i.status === 'active')
      if (stockFilter === 'low') return pgActive.some(i => i.qty > 0 && i.qty <= (i.lowStockThreshold||5))
      if (stockFilter === 'out') return pgActive.some(i => i.qty === 0)
      return true
    })
    return (
      <div className="space-y-4">
        {Breadcrumb}
        {StatsStrip}
        {isSuperAdmin && (
          <div className="flex justify-end">
            <button onClick={() => setShowAdd(true)} className="btn-primary text-sm px-4">+ Add Product</button>
          </div>
        )}
        {filteredPGNames.length === 0 ? (
          <div className="card text-center py-10 border-dashed">
            <p className="text-ink-3 text-sm">No products match this filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredPGNames.map(pg => {
              const pgItems  = groupScoped.filter(i => (i.productGroup || i.name) === pg)
              const pgActive = pgItems.filter(i => i.status === 'active')
              const pgLow    = pgActive.filter(i => i.qty > 0 && i.qty <= (i.lowStockThreshold||5)).length
              const pgOut    = pgActive.filter(i => i.qty === 0).length
              const pgQty    = pgActive.reduce((s, i) => s + i.qty, 0)
              const pgMRP    = pgActive.reduce((s, i) => s + i.qty * (i.sellingPrice||0), 0)
              const variants = pgActive.length
              const allOut   = pgOut === pgActive.length && pgActive.length > 0
              return (
                <div key={pg} onClick={() => goPG(pg)}
                  className={`card cursor-pointer hover:shadow-card-hover transition-all active:scale-95
                    ${allOut ? 'border-red-200 bg-red-50/40' : pgLow > 0 ? 'border-amber-200 bg-amber-50/20' : ''}`}>
                  <div className={`w-10 h-10 rounded-xl ${meta.iconBg} flex items-center justify-center text-xl mb-2`}>
                    {meta.icon}
                  </div>
                  <p className="font-semibold text-ink text-sm leading-tight">{pg}</p>
                  <p className="text-ink-3 text-xs mt-1">{variants} variant{variants !== 1 ? 's' : ''} · {pgQty} units</p>
                  <p className="text-ink-4 text-xs">{fmt.currency(pgMRP)}</p>
                </div>
              )
            })}
          </div>
        )}
        {Modals}
      </div>
    )
  }

  // ── Level 2: Items (variants) within a product group ───────────────
  const filtered = pgScoped
    .filter(i => {
      if (!stockFilter) return true
      if (stockFilter === 'low') return i.qty > 0 && i.qty <= (i.lowStockThreshold||5)
      if (stockFilter === 'out') return i.qty === 0
      return true
    })
    .sort(SORT_FNS[sort] || SORT_FNS.name)

  return (
    <div className="space-y-4">
      {Breadcrumb}
      {StatsStrip}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="select-field w-auto text-xs">
          <option value="name">Sort: Name A–Z</option>
          <option value="qty_desc">Sort: Qty ↓ High</option>
          <option value="qty_asc">Sort: Qty ↑ Low</option>
          <option value="value_desc">Sort: Value ↓</option>
          <option value="price_desc">Sort: Price ↓</option>
        </select>
        {isSuperAdmin && (
          <button onClick={() => setShowAdd(true)} className="btn-primary text-sm px-4 shrink-0">+ Add Product</button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card text-center py-10 border-dashed">
          <p className="text-ink-3 text-sm">No variants match this filter.</p>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <div className="hidden sm:grid grid-cols-[2fr_80px_80px_90px_140px] gap-3 px-4 py-2.5 bg-slate-50 border-b border-border-lt text-xs font-semibold text-ink-3 uppercase tracking-wide">
            <span>Variant</span>
            <span className="text-center">Qty</span>
            <span className="text-right">Price</span>
            <span className="text-right">Value</span>
            <span />
          </div>
          {filtered.map(item => {
            const isLow = item.qty > 0 && item.qty <= (item.lowStockThreshold||5)
            const isOut = item.qty === 0
            const value = item.qty * (item.sellingPrice||0)
            return (
              <div key={item.id}
                onClick={() => isSuperAdmin && setEditItem(item)}
                className={`px-4 py-3 border-b border-border-lt last:border-0 transition-colors hover:bg-slate-50
                  ${isSuperAdmin ? 'cursor-pointer' : ''}
                  ${isOut ? 'bg-red-50/40' : isLow ? 'bg-amber-50/40' : ''}`}>

                {/* Mobile */}
                <div className="sm:hidden flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl ${meta.iconBg} flex items-center justify-center text-lg shrink-0`}>{meta.icon}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-ink font-semibold text-sm">{item.subVariant || item.name}</p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className={`badge text-xs ${isOut ? 'badge-red' : isLow ? 'badge-amber' : 'badge-green'}`}>
                        {isOut ? 'Out' : `${item.qty} units${isLow ? ' ⚠' : ''}`}
                      </span>
                      <span className="text-ink-3 text-xs">{fmt.currency(item.sellingPrice)}</span>
                    </div>
                  </div>
                  {isSuperAdmin && (
                    <div className="flex gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                      <button onClick={() => onAdjust(item)} className="btn-ghost text-xs px-2 py-1 min-h-0 h-7 text-warning">±</button>
                      <button onClick={() => setPriceItem(item)} className="btn-ghost text-xs px-2 py-1 min-h-0 h-7 text-primary">₹</button>
                    </div>
                  )}
                </div>

                {/* Desktop */}
                <div className="hidden sm:grid grid-cols-[2fr_80px_80px_90px_140px] gap-3 items-center">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-8 h-8 rounded-lg ${meta.iconBg} flex items-center justify-center text-base shrink-0`}>{meta.icon}</div>
                    <div className="min-w-0">
                      <p className={`font-semibold text-sm truncate ${item.status==='inactive' ? 'text-ink-4 line-through' : 'text-ink'}`}>
                        {item.subVariant || item.name}
                      </p>
                      {item.status !== 'active' && (
                        <span className={`badge text-xs capitalize ${item.status==='inactive' ? 'badge-gray' : 'badge-amber'}`}>{item.status}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-center">
                    <span className={`badge text-xs ${isOut ? 'badge-red' : isLow ? 'badge-amber' : 'badge-green'}`}>
                      {isOut ? '0' : item.qty}{isLow && !isOut ? ' ⚠' : ''}
                    </span>
                  </div>
                  <div className="text-right flex items-center justify-end gap-1">
                    <p className="text-ink font-semibold text-sm">{fmt.currency(item.sellingPrice)}</p>
                    {isSuperAdmin && (
                      <button onClick={(e) => { e.stopPropagation(); setPriceItem(item) }}
                        className="text-ink-4 hover:text-primary text-xs opacity-60 hover:opacity-100">✏</button>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-primary font-semibold text-sm">{fmt.currency(value)}</p>
                  </div>
                  <div className="flex gap-1 justify-end flex-wrap" onClick={e => e.stopPropagation()}>
                    {isSuperAdmin && (
                      <>
                        <button onClick={() => onAdjust(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 h-7">± Adj</button>
                        <button onClick={() => setPriceItem(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 h-7">₹ Price</button>
                        <button onClick={() => handleToggleActive(item)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border h-7
                            ${item.status==='inactive' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>
                          {item.status==='inactive' ? '✓ On' : '⊘ Off'}
                        </button>
                        <button onClick={() => setConfirmDel(item)}
                          className="inline-flex items-center px-2 py-1 rounded-lg text-xs font-semibold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 h-7">🗑</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {Modals}
    </div>
  )
}

/* ─── Stock In sub-tab ───────────────────────────────────────────── */
function StockInTab({ items, isSuperAdmin }) {
  const { user } = useAuth()
  const { showToast } = useApp()
  const [showForm, setShowForm] = useState(false)
  const [itemId,      setItemId]      = useState('')
  const [qty,         setQty]         = useState('')
  const [costPerUnit, setCostPerUnit] = useState('')
  const [supplierId,  setSupplierId]  = useState('')
  const [supplier,    setSupplier]    = useState('')   // legacy free-text fallback when no supplier picked
  const [invoiceRef,  setInvoiceRef]  = useState('')
  const [notes,       setNotes]       = useState('')
  const [loading,     setLoading]     = useState(false)

  const { data: entries }   = useFirestoreSubscription((cb, e) => receivingService.subscribe(cb, e))
  const { data: suppliers } = useFirestoreSubscription((cb, e) => supplierService.subscribe(cb, e))
  const selectedItem = items.find((i) => i.id === itemId)

  const handleSubmit = async () => {
    if (!itemId) { showToast('Select a product', 'error'); return }
    if (!qty || Number(qty) <= 0) { showToast('Enter valid quantity', 'error'); return }
    setLoading(true)
    try {
      const chosenSupplier = suppliers.find((s) => s.id === supplierId)
      await receivingService.record({
        itemId, itemName: selectedItem.name,
        qtyReceived: Number(qty),
        costPerUnit: isSuperAdmin ? Number(costPerUnit || 0) : 0,
        supplierId: supplierId || null,
        supplier:   chosenSupplier ? chosenSupplier.name : supplier,
        invoiceRef, notes,
      }, user.uid, user.displayName || user.email)
      showToast(`✓ ${qty} × ${selectedItem.name} received${chosenSupplier ? ` from ${chosenSupplier.name}` : ''}`, 'success')
      setItemId(''); setQty(''); setCostPerUnit(''); setSupplierId(''); setSupplier(''); setInvoiceRef(''); setNotes('')
      setShowForm(false)
    } catch (err) { showToast(err.message, 'error') }
    finally { setLoading(false) }
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="card bg-primary-lt border-border-blue text-center">
          <p className="text-ink-3 text-xs font-medium">Total Receivings</p>
          <p className="font-bold text-primary text-2xl">{entries.length}</p>
        </div>
        <div className="card text-center">
          <p className="text-ink-3 text-xs font-medium">Units Received (Total)</p>
          <p className="font-bold text-ink text-2xl">{entries.reduce((s, e) => s + (e.qtyReceived || 0), 0)}</p>
        </div>
      </div>

      <button onClick={() => setShowForm(!showForm)} className="btn-primary w-full sm:w-auto">
        {showForm ? '✕ Cancel' : '+ Record Stock Received'}
      </button>

      {/* Inline form */}
      {showForm && (
        <div className="card border-border-blue bg-primary-lt space-y-3">
          <h3 className="font-body font-semibold text-ink text-sm">Record New Stock</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="label">Product *</label>
              <select value={itemId} onChange={(e) => { setItemId(e.target.value); const it = items.find(i=>i.id===e.target.value); if(it&&isSuperAdmin) setCostPerUnit(it.costPrice||'') }} className="select-field">
                <option value="">— Select Product —</option>
                {items.filter(i=>i.status!=='out-of-print').map(i=>(
                  <option key={i.id} value={i.id}>{i.subVariant ? `${i.productGroup||i.category} · ${i.subVariant}` : i.name} — {i.qty} in stock</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Qty Received *</label>
              <input type="number" value={qty} onChange={(e)=>setQty(e.target.value)} onFocus={(e)=>e.target.select()} className="input-field" min={1} placeholder="0" />
            </div>
            {isSuperAdmin && (
              <div>
                <label className="label">Cost Per Unit (₹)</label>
                <input type="number" value={costPerUnit} onChange={(e)=>setCostPerUnit(e.target.value)} onFocus={(e)=>e.target.select()} className="input-field" min={0} />
                {selectedItem && Number(costPerUnit) > selectedItem.sellingPrice && (
                  <p className="text-danger text-xs mt-1">⚠ Cost exceeds selling price!</p>
                )}
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="label">Supplier
                {supplierId && <span className="text-success text-xs font-normal ml-1">— linked to ledger (purchase will be recorded as payable)</span>}
                {!supplierId && supplier.trim() && <span className="text-ink-4 text-xs font-normal ml-1">— name only (not linked to ledger)</span>}
              </label>
              {supplierId ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-green-200 bg-success-lt">
                  <span className="text-success text-base">🏷️</span>
                  <span className="flex-1 text-ink font-semibold text-sm">
                    {suppliers.find((s) => s.id === supplierId)?.name}
                  </span>
                  <button type="button" onClick={() => setSupplierId('')}
                    className="text-ink-4 hover:text-danger text-sm">✕</button>
                </div>
              ) : suppliers.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  <select value="" onChange={(e) => { setSupplierId(e.target.value); setSupplier('') }}
                    className="select-field text-sm">
                    <option value="">— Pick registered supplier —</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}{(s.currentBalance || 0) > 0 ? ` (owe ${fmt.currency(s.currentBalance)})` : ''}
                      </option>
                    ))}
                  </select>
                  <input value={supplier} onChange={(e) => setSupplier(e.target.value)}
                    className="input-field text-sm" placeholder="…or type a one-off name" />
                </div>
              ) : (
                <input value={supplier} onChange={(e) => setSupplier(e.target.value)}
                  className="input-field text-sm" placeholder="Supplier name (no suppliers registered yet)" />
              )}
            </div>
            <div>
              <label className="label">Invoice / Challan No.</label>
              <input value={invoiceRef} onChange={(e)=>setInvoiceRef(e.target.value)} className="input-field" placeholder="Optional" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Notes</label>
              <input value={notes} onChange={(e)=>setNotes(e.target.value)} className="input-field" placeholder="Optional remarks" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSubmit} disabled={loading} className="btn-primary">
              {loading ? 'Saving…' : '✓ Confirm Receipt'}
            </button>
          </div>
        </div>
      )}

      {/* Receiving log */}
      {entries.length === 0 ? (
        <div className="card text-center py-12 border-dashed">
          <p className="text-3xl mb-2">📥</p>
          <p className="text-ink-3 text-sm">No receiving entries yet.</p>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-border-lt">
            <h3 className="font-body font-semibold text-ink-2 text-sm">Receiving History</h3>
          </div>
          {entries.map((e) => (
            <div key={e.id} className="flex items-start gap-3 px-4 py-3 border-b border-border-lt last:border-0 hover:bg-slate-50">
              <div className="w-9 h-9 rounded-xl bg-primary-lt border border-border-blue flex items-center justify-center text-lg shrink-0">📥</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-ink font-semibold text-sm">{e.itemName}</p>
                  {e.supplierId && <span className="badge badge-green text-xs">📒 ledger</span>}
                </div>
                <p className="text-ink-3 text-xs">{fmt.date(e.date)}{e.supplier ? ` · ${e.supplier}` : ''}{e.invoiceRef ? ` · #${e.invoiceRef}` : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-success">+{e.qtyReceived} units</p>
                {isSuperAdmin && e.costPerUnit > 0 && <p className="text-ink-3 text-xs">{fmt.currency(e.costPerUnit)}/unit · {fmt.currency(e.totalCost)}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ─── Audit sub-tab ──────────────────────────────────────────────── */
function AuditTab({ items, isSuperAdmin }) {
  const { user } = useAuth()
  const { showToast } = useApp()
  const [adjustments, setAdjustments] = useState({}) // itemId → {physical, reason}
  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState({})

  const setAdj = (id, field, val) =>
    setAdjustments((prev) => ({ ...prev, [id]: { ...prev[id], [field]: val } }))

  const handleSingleAdjust = async (item) => {
    const adj = adjustments[item.id]
    if (!adj?.physical && adj?.physical !== 0) { showToast('Enter physical count', 'error'); return }
    if (!adj?.reason || adj.reason.trim().length < 5) { showToast('Reason required (min 5 chars)', 'error'); return }
    const delta = Number(adj.physical) - item.qty
    if (delta === 0) { showToast('No variance — count matches system qty', 'info'); return }
    setLoading(item.id)
    try {
      await inventoryService.adjustStock(item.id, delta, adj.reason, user.uid, item.qty)
      await auditService.log('STOCK_AUDIT', item.id, { qty: item.qty }, { qty: Number(adj.physical), reason: adj.reason }, user.uid)
      showToast(`✓ ${item.name} adjusted by ${delta > 0 ? '+' : ''}${delta}`, 'success')
      setSaved((p) => ({ ...p, [item.id]: true }))
      setAdjustments((p) => { const n = { ...p }; delete n[item.id]; return n })
      setTimeout(() => setSaved((p) => { const n = { ...p }; delete n[item.id]; return n }), 3000)
    } catch (err) { showToast(err.message, 'error') }
    finally { setLoading(null) }
  }

  const activeItems = items.filter((i) => i.status === 'active')

  return (
    <div className="space-y-4">
      <div className="card-blue text-sm text-ink-2 font-body">
        <p className="font-semibold text-ink mb-1">📋 How to use Stock Audit</p>
        <p>Enter the <strong>physical count</strong> for any item where the quantity differs from the system. Add a reason, then click <strong>Save</strong>. Only enter rows with discrepancies.</p>
      </div>

      {!isSuperAdmin && (
        <div className="card border-amber-200 bg-warning-lt text-sm text-warning font-body font-medium">
          ⚠ Stock adjustments require Super Admin access.
        </div>
      )}

      <div className="card overflow-hidden p-0">
        {/* Header */}
        <div className="hidden sm:grid grid-cols-[2fr_80px_100px_1fr_100px] gap-3 px-4 py-2.5 bg-slate-50 border-b border-border-lt text-xs font-semibold text-ink-3 uppercase tracking-wide">
          <span>Product</span><span className="text-center">System Qty</span>
          <span className="text-center">Physical Count</span>
          <span>Reason</span><span />
        </div>

        {activeItems.map((item) => {
          const adj = adjustments[item.id] || {}
          const physical = adj.physical !== undefined ? Number(adj.physical) : null
          const variance = physical !== null ? physical - item.qty : null
          const hasSaved = saved[item.id]

          return (
            <div key={item.id} className={`px-4 py-3 border-b border-border-lt last:border-0 ${hasSaved ? 'bg-success-lt' : ''}`}>
              {/* Mobile */}
              <div className="sm:hidden space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-ink font-semibold text-sm">{item.name}</p>
                  <span className="badge badge-blue text-xs">{item.qty} in system</span>
                </div>
                {hasSaved ? <p className="text-success text-xs font-semibold">✓ Saved</p> : isSuperAdmin && (
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" value={adj.physical ?? ''} onChange={(e)=>setAdj(item.id,'physical',e.target.value)}
                      className="input-field text-sm" placeholder="Physical count" min={0} />
                    <input value={adj.reason||''} onChange={(e)=>setAdj(item.id,'reason',e.target.value)}
                      className="input-field text-sm" placeholder="Reason" />
                    {variance !== null && variance !== 0 && (
                      <p className={`col-span-2 text-xs font-semibold ${variance>0?'text-success':'text-danger'}`}>
                        Variance: {variance>0?'+':''}{variance} units
                      </p>
                    )}
                    <button onClick={()=>handleSingleAdjust(item)} disabled={loading===item.id}
                      className="col-span-2 btn-primary text-xs py-2">
                      {loading===item.id?'Saving…':'Save Adjustment'}
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop */}
              <div className="hidden sm:grid grid-cols-[2fr_80px_100px_1fr_100px] gap-3 items-center">
                <div>
                  <p className="text-ink font-medium text-sm">{item.name}</p>
                  <p className="text-ink-4 text-xs">{item.category}{item.subCategory?` · ${item.subCategory}`:''}</p>
                </div>
                <div className="text-center"><span className="badge badge-blue">{item.qty}</span></div>
                <div>
                  {hasSaved ? <span className="text-success text-sm font-semibold">✓ Saved</span> : isSuperAdmin ? (
                    <input type="number" value={adj.physical??''} onChange={(e)=>setAdj(item.id,'physical',e.target.value)}
                      className="input-field text-sm text-center" placeholder="Enter count" min={0} />
                  ) : <span className="text-ink-4 text-xs">—</span>}
                </div>
                <div>
                  {!hasSaved && isSuperAdmin && (
                    <>
                      <input value={adj.reason||''} onChange={(e)=>setAdj(item.id,'reason',e.target.value)}
                        className="input-field text-sm" placeholder="Reason for variance" />
                      {variance !== null && variance !== 0 && (
                        <p className={`text-xs mt-0.5 font-semibold ${variance>0?'text-success':'text-danger'}`}>
                          Δ {variance>0?'+':''}{variance}
                        </p>
                      )}
                    </>
                  )}
                </div>
                <div className="flex justify-end">
                  {!hasSaved && isSuperAdmin && (adj.physical !== undefined) && (
                    <button onClick={()=>handleSingleAdjust(item)} disabled={loading===item.id}
                      className="btn-primary text-xs px-3 py-1.5 min-h-0 h-8">
                      {loading===item.id?'…':'Save'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ─── Valuation sub-tab ──────────────────────────────────────────── */
function ValuationTab({ items, isSuperAdmin }) {
  const active = items.filter((i) => i.status === 'active' && i.qty > 0)
  const totalMRP  = active.reduce((s, i) => s + i.qty * (i.sellingPrice || 0), 0)
  const totalCost = active.reduce((s, i) => s + i.qty * (i.costPrice   || 0), 0)

  const byCategory = {}
  const resolveGroup = (i) => i.group === 'stationery' ? 'accessories' : (i.group || '')
  active.forEach((i) => {
    const g = resolveGroup(i)
    const grp = (g === 'apparel' || CATEGORIES.APPAREL.includes(i.category)) ? 'Apparel'
      : (g === 'books' || CATEGORIES.BOOKS.includes(i.category)) ? 'Books' : 'Accessories'
    if (!byCategory[grp]) byCategory[grp] = { mrp: 0, cost: 0, units: 0, items: 0 }
    byCategory[grp].mrp   += i.qty * (i.sellingPrice || 0)
    byCategory[grp].cost  += i.qty * (i.costPrice    || 0)
    byCategory[grp].units += i.qty
    byCategory[grp].items += 1
  })

  return (
    <div className="space-y-4">
      {/* Grand total */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="card bg-primary-lt border-border-blue">
          <p className="text-ink-3 text-xs font-medium">Total Stock Value (MRP)</p>
          <p className="font-bold text-primary text-xl mt-1">{fmt.currency(totalMRP)}</p>
          <p className="text-ink-4 text-xs mt-0.5">{active.length} SKUs · {active.reduce((s,i)=>s+i.qty,0)} units</p>
        </div>
        {isSuperAdmin && (
          <>
            <div className="card">
              <p className="text-ink-3 text-xs font-medium">Total Stock Value (Cost)</p>
              <p className="font-bold text-ink text-xl mt-1">{fmt.currency(totalCost)}</p>
            </div>
            <div className="card bg-success-lt border-green-200">
              <p className="text-ink-3 text-xs font-medium">Gross Potential Margin</p>
              <p className="font-bold text-success text-xl mt-1">{fmt.currency(totalMRP - totalCost)}</p>
              <p className="text-success/70 text-xs mt-0.5">
                {totalMRP > 0 ? Math.round(((totalMRP - totalCost) / totalMRP) * 100) : 0}% of MRP
              </p>
            </div>
          </>
        )}
      </div>

      {/* Category breakdown */}
      <div className="card overflow-hidden p-0">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-border-lt">
          <h3 className="font-body font-semibold text-ink-2 text-sm">Category-wise Breakdown</h3>
        </div>
        {Object.entries(byCategory).map(([grp, data]) => {
          const ICONS = { Apparel: '👘', Accessories: '📿', Books: '📚' }
          const pct = totalMRP > 0 ? Math.round((data.mrp / totalMRP) * 100) : 0
          return (
            <div key={grp} className="px-4 py-3.5 border-b border-border-lt last:border-0">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{ICONS[grp]}</span>
                  <span className="font-semibold text-ink text-sm">{grp}</span>
                  <span className="badge badge-gray text-xs">{data.items} SKUs · {data.units} units</span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-primary text-sm">{fmt.currency(data.mrp)}</p>
                  {isSuperAdmin && <p className="text-ink-4 text-xs">Cost: {fmt.currency(data.cost)}</p>}
                </div>
              </div>
              {/* Progress bar */}
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-ink-4 text-xs mt-1">{pct}% of total MRP value</p>
            </div>
          )
        })}
      </div>

      {/* Item-level value table */}
      <div className="card overflow-hidden p-0">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-border-lt flex items-center justify-between">
          <h3 className="font-body font-semibold text-ink-2 text-sm">All Products — Value Breakdown</h3>
        </div>
        <div className="hidden sm:grid grid-cols-[2fr_80px_80px_90px] gap-3 px-4 py-2 bg-white border-b border-border-lt text-xs font-semibold text-ink-3 uppercase">
          <span>Product</span><span className="text-center">Qty</span><span className="text-right">Price</span><span className="text-right">Value</span>
        </div>
        {active.sort((a,b)=>(b.qty*b.sellingPrice)-(a.qty*a.sellingPrice)).map((item) => (
          <div key={item.id} className="px-4 py-2.5 border-b border-border-lt last:border-0 hover:bg-slate-50">
            <div className="flex items-center justify-between sm:hidden">
              <div><p className="text-ink text-sm font-medium">{item.name}</p><p className="text-ink-4 text-xs">{item.qty} × {fmt.currency(item.sellingPrice)}</p></div>
              <p className="font-bold text-primary text-sm">{fmt.currency(item.qty * item.sellingPrice)}</p>
            </div>
            <div className="hidden sm:grid grid-cols-[2fr_80px_80px_90px] gap-3 items-center">
              <div><p className="text-ink text-sm font-medium">{item.name}</p><p className="text-ink-4 text-xs">{item.category}</p></div>
              <p className="text-center text-ink text-sm">{item.qty}</p>
              <p className="text-right text-ink-3 text-sm">{fmt.currency(item.sellingPrice)}</p>
              <p className="text-right font-bold text-primary text-sm">{fmt.currency(item.qty * item.sellingPrice)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ─── Main component ─────────────────────────────────────────────── */
export default function InventoryManagement() {
  const { isSuperAdmin } = useAuth()
  const [subTab, setSubTab] = useState('catalog')
  const [adjustItem, setAdjustItem] = useState(null)

  const { data: items, loading, error } = useFirestoreSubscription(
    (cb, e) => inventoryService.subscribe(cb, e)
  )

  if (loading) return <PageLoader />

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4">
      <FirestoreRulesAlert error={error} />

      {/* Page title */}
      <div>
        <h2 className="page-title text-lg">Inventory Management</h2>
        <p className="text-ink-3 text-xs mt-0.5">
          {items.filter(i=>i.status==='active').length} active products ·{' '}
          {items.filter(i=>i.status==='active').reduce((s,i)=>s+i.qty,0)} total units
        </p>
      </div>

      {/* Sub-tab bar */}
      <div className="flex gap-1 bg-panel-bg border border-border-lt rounded-xl p-1 overflow-x-auto scrollbar-none">
        {SUB_TABS.map((tab) => (
          <button key={tab.id} onClick={() => setSubTab(tab.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-body font-semibold whitespace-nowrap flex-1 justify-center transition-all
              ${subTab === tab.id
                ? 'bg-white text-primary shadow-card border border-border-lt'
                : 'text-ink-3 hover:text-ink'
              }`}>
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Sub-tab content */}
      {subTab === 'catalog'   && <CatalogTab   items={items} isSuperAdmin={isSuperAdmin} onEdit={setAdjustItem} onAdjust={setAdjustItem} />}
      {subTab === 'stockin'   && <StockInTab   items={items} isSuperAdmin={isSuperAdmin} />}
      {subTab === 'audit'     && <AuditTab     items={items} isSuperAdmin={isSuperAdmin} />}
      {subTab === 'valuation' && <ValuationTab items={items} isSuperAdmin={isSuperAdmin} />}
    </div>
  )
}
