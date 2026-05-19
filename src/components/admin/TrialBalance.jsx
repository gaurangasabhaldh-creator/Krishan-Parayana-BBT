import { useState, useEffect } from 'react'
import { debtorService } from '../../services/debtorService'
import { supplierService } from '../../services/supplierService'
import { accountService } from '../../services/accountService'
import { inventoryService } from '../../services/inventoryService'
import { fmt } from '../../utils/formatters'

/**
 * Trial Balance — snapshot of current balances for every account in the app.
 *
 * Sections:
 *   ASSETS
 *     - Cash & Bank accounts (current balances)
 *     - Debtors (sum of all positive balances = receivables)
 *     - Inventory (qty × costPrice valuation)
 *   LIABILITIES
 *     - Suppliers / Creditors (sum of all positive balances = payables)
 *
 * Net Worth = Total Assets − Total Liabilities (rough indicator).
 */
export default function TrialBalance() {
  const [accounts,  setAccounts]  = useState([])
  const [debtors,   setDebtors]   = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [inventory, setInventory] = useState([])
  const [loading,   setLoading]   = useState(true)

  useEffect(() => {
    (async () => {
      setLoading(true)
      try {
        const [a, d, s, i] = await Promise.all([
          accountService.getAll(),
          debtorService.getAll(),
          supplierService.getAll(),
          inventoryService.getAll(),
        ])
        setAccounts(a); setDebtors(d); setSuppliers(s); setInventory(i)
      } finally { setLoading(false) }
    })()
  }, [])

  if (loading) return <div className="card text-center py-12"><div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin mx-auto" /></div>

  // ── Assets ──────────────────────────────────────────────────────────
  const cashBankTotal = accounts.reduce((s, a) => s + (a.currentBalance || 0), 0)
  const debtorsTotal  = debtors.reduce((s, d) => s + Math.max(0, d.currentBalance || 0), 0)
  const stockValue    = inventory
    .filter((i) => i.status === 'active')
    .reduce((s, i) => s + (i.qty || 0) * (i.costPrice || 0), 0)
  const totalAssets   = cashBankTotal + debtorsTotal + stockValue

  // Customer credit balances (we owe THEM money — also a liability)
  const customerCredit = debtors.reduce((s, d) => s + Math.max(0, -(d.currentBalance || 0)), 0)
  const suppliersTotal = suppliers.reduce((s, sp) => s + Math.max(0, sp.currentBalance || 0), 0)
  const supplierAdvance = suppliers.reduce((s, sp) => s + Math.max(0, -(sp.currentBalance || 0)), 0)
  const totalLiabilities = suppliersTotal + customerCredit

  const netWorth = totalAssets + supplierAdvance - totalLiabilities

  const Row = ({ label, count, amount, sub, indent = false, kind = 'normal' }) => {
    const amtColor = kind === 'total'   ? 'text-ink font-bold text-base'
                    : kind === 'header' ? 'text-ink-3 font-semibold uppercase text-xs'
                    : kind === 'net'    ? (amount >= 0 ? 'text-success font-bold text-lg' : 'text-danger font-bold text-lg')
                    : 'text-ink font-semibold text-sm'
    const labelClass = kind === 'header' ? 'text-ink-3 font-semibold uppercase text-xs tracking-wide'
                     : kind === 'total'  ? 'text-ink font-bold text-sm'
                     : 'text-ink-2 text-sm'
    return (
      <div className={`grid grid-cols-[1fr_auto_auto] gap-3 px-4 py-2.5 items-center
        ${kind === 'header' ? 'bg-slate-50' : ''}
        ${kind === 'total' ? 'bg-slate-50 border-t-2 border-border-lt' : 'border-b border-border-lt last:border-0'}`}>
        <div className={indent ? 'pl-6' : ''}>
          <span className={labelClass}>{label}</span>
          {sub && <p className="text-ink-4 text-xs">{sub}</p>}
        </div>
        <span className="text-ink-4 text-xs">{count != null ? `${count} ${count === 1 ? 'item' : 'items'}` : ''}</span>
        <span className={amtColor}>{amount != null ? fmt.currency(amount) : ''}</span>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="card-blue text-xs text-ink-3">
        <p className="font-semibold text-ink mb-0.5">Trial Balance — as of now</p>
        <p>A snapshot of every account's current balance. Assets vs Liabilities — Tally-style.</p>
      </div>

      {/* Assets */}
      <div className="card overflow-hidden p-0">
        <Row label="ASSETS" kind="header" />
        <Row label="Cash & Bank Accounts" count={accounts.length} amount={cashBankTotal} sub="Total of Cash in Hand + Bank + UPI ledgers" />
        {accounts.map((a) => (
          <Row key={a.id} label={`${a.icon || '•'} ${a.name}`} indent
            amount={a.currentBalance || 0}
            sub={(a.currentBalance || 0) < 0 ? 'overdrawn' : null} />
        ))}
        <Row label="Debtors (Receivables)" count={debtors.filter((d) => (d.currentBalance || 0) > 0).length}
          amount={debtorsTotal} sub="Money owed TO you by customers" />
        <Row label="Stock in Hand (at cost)" count={inventory.filter((i) => i.status === 'active' && i.qty > 0).length}
          amount={stockValue} sub="Inventory value at cost price" />
        {supplierAdvance > 0 && (
          <Row label="Supplier Advances Paid" count={suppliers.filter((s) => (s.currentBalance || 0) < 0).length}
            amount={supplierAdvance} sub="Money you've paid ahead to suppliers" />
        )}
        <Row label="TOTAL ASSETS" kind="total" amount={totalAssets + supplierAdvance} />
      </div>

      {/* Liabilities */}
      <div className="card overflow-hidden p-0">
        <Row label="LIABILITIES" kind="header" />
        <Row label="Suppliers / Creditors (Payables)" count={suppliers.filter((s) => (s.currentBalance || 0) > 0).length}
          amount={suppliersTotal} sub="Money YOU owe to suppliers" />
        {customerCredit > 0 && (
          <Row label="Customer Credit Balances" count={debtors.filter((d) => (d.currentBalance || 0) < 0).length}
            amount={customerCredit} sub="Customers who've overpaid — you owe them" />
        )}
        <Row label="TOTAL LIABILITIES" kind="total" amount={totalLiabilities} />
      </div>

      {/* Net Worth */}
      <div className={`card text-center border-2 ${netWorth >= 0 ? 'border-green-200 bg-success-lt' : 'border-red-200 bg-danger-lt'}`}>
        <p className="text-ink-3 text-xs font-medium">NET WORTH (Assets − Liabilities)</p>
        <p className={`font-bold text-3xl mt-1 ${netWorth >= 0 ? 'text-success' : 'text-danger'}`}>
          {fmt.currency(netWorth)}
        </p>
        <p className="text-ink-4 text-xs mt-1">
          {netWorth >= 0
            ? 'Your business is in surplus'
            : 'Liabilities exceed assets — review payables'}
        </p>
      </div>

      <div className="card-blue text-xs text-ink-3">
        <p>💡 <strong>Note:</strong> This isn't a strict double-entry trial balance. It's a Tally-lite "as-of-now" snapshot using each account's <code className="bg-primary-md px-1 rounded">currentBalance</code> field. Stock value uses cost price × current qty.</p>
      </div>
    </div>
  )
}
