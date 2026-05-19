import { useState, useEffect } from 'react'
import { useAuth } from '../../context/AuthContext'
import { accountService } from '../../services/accountService'
import { useFirestoreSubscription } from '../../hooks/useFirestore'
import { fmt } from '../../utils/formatters'
import { PageLoader } from '../common/LoadingSpinner'
import FirestoreRulesAlert from '../common/FirestoreRulesAlert'
import AccountLedgerPanel from './AccountLedgerPanel'

function AccountCard({ account, onClick }) {
  const balance = account.currentBalance || 0
  const colorClass =
    balance > 0 ? 'border-green-200 bg-success-lt'
    : balance < 0 ? 'border-red-200 bg-danger-lt'
    : 'border-border-lt'
  const balColor =
    balance > 0 ? 'text-success'
    : balance < 0 ? 'text-danger'
    : 'text-ink-3'

  return (
    <button onClick={onClick}
      className={`card text-left hover:shadow-card-hover transition-all ${colorClass}`}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{account.icon || '💰'}</span>
          <div>
            <p className="text-ink font-bold text-sm">{account.name}</p>
            <p className="text-ink-4 text-xs capitalize">{account.type}</p>
          </div>
        </div>
      </div>
      <p className={`font-bold text-2xl ${balColor}`}>{fmt.currency(Math.abs(balance))}</p>
      {balance < 0 && <p className="text-danger text-xs">(overdrawn)</p>}
      <p className="text-ink-4 text-xs mt-1">tap to view ledger →</p>
    </button>
  )
}

export default function AccountsTab() {
  const { isSuperAdmin } = useAuth()
  const [selected, setSelected] = useState(null)

  useEffect(() => { accountService.ensureDefaults() }, [])

  const { data: accounts, loading, error } = useFirestoreSubscription(
    (cb, e) => accountService.subscribe(cb, e)
  )

  if (loading) return <PageLoader />

  const totalBalance = accounts.reduce((s, a) => s + (a.currentBalance || 0), 0)

  if (!isSuperAdmin) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="card border-amber-200 bg-warning-lt text-warning text-sm">
          ⚠ Accounts module is visible only to Super Admin.
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4">
      <FirestoreRulesAlert error={error} />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="page-title text-lg">Accounts</h2>
          <p className="text-ink-3 text-xs mt-0.5">
            Cash, Bank & UPI ledgers — tap any account to see all in/out entries
          </p>
        </div>
      </div>

      {/* Total balance card */}
      <div className="card bg-primary-lt border-border-blue text-center">
        <p className="text-ink-3 text-xs font-medium">Total Cash & Bank Balance</p>
        <p className={`font-bold text-3xl mt-1 ${totalBalance >= 0 ? 'text-primary' : 'text-danger'}`}>
          {fmt.currency(totalBalance)}
        </p>
        <p className="text-ink-4 text-xs mt-1">{accounts.length} account{accounts.length !== 1 ? 's' : ''}</p>
      </div>

      {/* Account cards */}
      {accounts.length === 0 ? (
        <div className="card text-center py-14 border-dashed">
          <p className="text-4xl mb-3">💰</p>
          <p className="text-ink-3 text-sm">No accounts yet. They'll be created automatically on first use.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {accounts.map((a) => (
            <AccountCard key={a.id} account={a} onClick={() => setSelected(a)} />
          ))}
        </div>
      )}

      {/* How it works */}
      <div className="card-blue text-xs text-ink-3 space-y-1">
        <p className="font-semibold text-ink">How accounts update automatically</p>
        <p>• <strong>Cash Sale</strong> → adds to Cash in Hand</p>
        <p>• <strong>Debtor pays</strong> → adds to the chosen account (Cash / Bank / UPI)</p>
        <p>• <strong>Pay Supplier</strong> → deducts from the chosen account</p>
        <p>• <strong>Void / Delete</strong> a transaction → automatically reverses the account entry too</p>
      </div>

      {selected && (
        <AccountLedgerPanel account={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}
