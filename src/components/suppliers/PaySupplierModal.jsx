import { useState, useEffect } from 'react'
import Modal from '../common/Modal'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { supplierService } from '../../services/supplierService'
import { accountService, modeToAccountId } from '../../services/accountService'
import { useFirestoreSubscription } from '../../hooks/useFirestore'
import { fmt } from '../../utils/formatters'

const PAYMENT_MODES = [
  { id: 'Cash',          icon: '💵' },
  { id: 'UPI',           icon: '📱' },
  { id: 'Bank Transfer', icon: '🏦' },
  { id: 'Cheque',        icon: '📝' },
  { id: 'Other',         icon: '💳' },
]

export default function PaySupplierModal({ isOpen, onClose, supplier }) {
  const { user } = useAuth()
  const { showToast } = useApp()
  const [amount,    setAmount]    = useState('')
  const [mode,      setMode]      = useState('Cash')
  const [reference, setReference] = useState('')
  const [notes,     setNotes]     = useState('')
  const [accountId, setAccountId] = useState('')
  const [loading,   setLoading]   = useState(false)

  const { data: accounts } = useFirestoreSubscription((cb, e) => accountService.subscribe(cb, e))
  useEffect(() => { accountService.ensureDefaults() }, [])

  useEffect(() => {
    if (isOpen) {
      setAmount(''); setMode('Cash'); setReference(''); setNotes('')
    }
  }, [isOpen])

  // Auto-pick account based on mode
  useEffect(() => {
    if (!isOpen || accounts.length === 0) return
    const defaultId = modeToAccountId(mode)
    if (accounts.find((a) => a.id === defaultId)) setAccountId(defaultId)
    else setAccountId(accounts[0].id)
  }, [mode, accounts, isOpen])

  if (!supplier) return null

  const balance = supplier.currentBalance || 0
  const payable = balance > 0 ? balance : 0

  const handleSubmit = async () => {
    const amt = Number(amount)
    if (!amt || amt <= 0) { showToast('Enter a valid amount', 'error'); return }
    if (!accountId) { showToast('Please select an account to pay from', 'error'); return }
    setLoading(true)
    try {
      await supplierService.payToSupplierWithAccount(supplier.id, accountId, {
        amount: amt, mode, reference: reference.trim(), notes: notes.trim(),
        supplierName: supplier.name,
      }, user.uid)
      showToast(`Paid ${fmt.currency(amt)} to ${supplier.name}`, 'success')
      onClose()
    } catch (err) { showToast(err.message || 'Failed', 'error') }
    finally { setLoading(false) }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Pay ${supplier.name}`} size="md"
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSubmit} disabled={loading || !amount} className="btn-primary">
            {loading ? 'Saving…' : '💰 Record Payment'}
          </button>
        </>
      }>
      <div className="space-y-4">
        {/* Current balance */}
        <div className={`rounded-xl p-3 border ${balance > 0 ? 'bg-danger-lt border-red-200' : 'bg-success-lt border-green-200'}`}>
          <p className="text-ink-3 text-xs font-medium">Current Balance</p>
          <p className={`font-bold text-xl ${balance > 0 ? 'text-danger' : 'text-success'}`}>
            {fmt.currency(Math.abs(balance))}
            <span className="text-xs font-normal text-ink-3 ml-2">
              {balance > 0 ? 'payable' : balance < 0 ? 'advance with us' : 'settled'}
            </span>
          </p>
        </div>

        {/* Amount */}
        <div>
          <label className="label">Payment Amount (₹) *</label>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="input-field text-lg font-semibold" min={0.01} step={0.01} placeholder="0.00" autoFocus />
          {payable > 0 && amount && Number(amount) === payable && (
            <p className="text-success text-xs mt-1">✓ This will settle the supplier balance</p>
          )}
          {payable > 0 && amount && Number(amount) > payable && (
            <p className="text-warning text-xs mt-1">⚠ Overpayment — supplier will hold {fmt.currency(Number(amount) - payable)} as advance</p>
          )}
          {payable > 0 && (
            <button type="button" onClick={() => setAmount(payable.toString())}
              className="text-primary text-xs font-semibold mt-1 hover:underline">
              Pay full ({fmt.currency(payable)})
            </button>
          )}
        </div>

        {/* Payment mode */}
        <div>
          <label className="label">Payment Mode *</label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {PAYMENT_MODES.map((m) => (
              <button key={m.id} type="button" onClick={() => setMode(m.id)}
                className={`py-2 rounded-lg text-xs font-semibold border transition-all
                  ${mode === m.id
                    ? 'bg-primary text-white border-primary shadow-sm'
                    : 'bg-white border-border-lt text-ink-3 hover:border-primary'}`}>
                <span className="block text-base">{m.icon}</span>
                <span>{m.id}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Pay-from account picker */}
        {accounts.length > 0 && (
          <div>
            <label className="label">Pay from Account *</label>
            <div className="grid grid-cols-3 gap-2">
              {accounts.map((a) => (
                <button key={a.id} type="button" onClick={() => setAccountId(a.id)}
                  className={`py-2 rounded-lg text-xs font-semibold border transition-all
                    ${accountId === a.id ? 'bg-amber-600 text-white border-amber-600 shadow-sm' : 'bg-white border-border-lt text-ink-3 hover:border-amber-500'}`}>
                  <span className="block text-base">{a.icon}</span>
                  <span className="block">{a.name}</span>
                  <span className="block text-[10px] opacity-70">{fmt.currency(a.currentBalance || 0)}</span>
                </button>
              ))}
            </div>
            <p className="text-ink-4 text-xs mt-1">Money leaves the selected account ledger.</p>
          </div>
        )}

        {/* Reference */}
        <div>
          <label className="label">Reference / Txn ID <span className="text-ink-4 font-normal">(optional)</span></label>
          <input value={reference} onChange={(e) => setReference(e.target.value)}
            className="input-field" placeholder="e.g. UPI ref, cheque no., invoice no." />
        </div>

        {/* Notes */}
        <div>
          <label className="label">Notes <span className="text-ink-4 font-normal">(optional)</span></label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)}
            className="input-field" placeholder="Anything to remember about this payment" />
        </div>
      </div>
    </Modal>
  )
}
