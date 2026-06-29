import { useState, useEffect } from 'react'
import { useAuth } from './context/AuthContext'
import { useApp } from './context/AppContext'
import { debtorService } from './services/debtorService'
import { computeAgingForDebtor } from './utils/agingUtils'
import { fmt } from './utils/formatters'
import LoginPage from './components/auth/LoginPage'
import Header from './components/layout/Header'
import TabBar from './components/layout/TabBar'
import Toast from './components/common/Toast'
import OfflineBanner from './components/common/OfflineBanner'
import Dashboard from './components/dashboard/Dashboard'
import InventoryManagement from './components/inventory/InventoryManagement'
import SalesTab from './components/sales/SalesTab'
import DebtorsTab from './components/debtors/DebtorsTab'
import SuppliersTab from './components/suppliers/SuppliersTab'
import AccountsTab from './components/accounts/AccountsTab'
import AgingReport from './components/aging/AgingReport'
import AdminLog from './components/admin/AdminLog'

function OverdueAlert() {
  const { setActiveTab } = useApp()
  const [show, setShow] = useState(false)
  const [overdueDebtors, setOverdueDebtors] = useState([])
  const [totalOverdue, setTotalOverdue] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function check() {
      try {
        const debtors = await debtorService.getAll()
        const active = debtors.filter((d) => (d.currentBalance || 0) > 0)
        const results = []
        let total = 0

        for (const d of active) {
          const ledger = await debtorService.getLedger(d.id)
          const { buckets } = computeAgingForDebtor(ledger)
          const overdueAmt = (buckets.days7_14 || 0) + (buckets.days14_30 || 0) + (buckets.days30plus || 0)
          if (overdueAmt > 0) {
            results.push({ name: d.name, amount: overdueAmt, balance: d.currentBalance })
            total += overdueAmt
          }
        }

        if (!cancelled && results.length > 0) {
          setOverdueDebtors(results)
          setTotalOverdue(total)
          setShow(true)
        }
      } catch {}
    }
    check()
    return () => { cancelled = true }
  }, [])

  if (!show) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
      <div className="bg-white rounded-modal shadow-modal border border-border-lt w-full max-w-md animate-slide-up overflow-hidden">
        <div className="bg-gradient-to-r from-red-500 to-orange-500 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <h3 className="text-white font-bold text-base">Overdue Payments</h3>
              <p className="text-white/80 text-xs">Debts pending more than 7 days</p>
            </div>
          </div>
          <button onClick={() => setShow(false)} className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center text-sm font-bold transition-colors">✕</button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-danger-lt border border-red-200 p-3 text-center">
              <p className="text-ink-3 text-xs font-medium">Overdue Debtors</p>
              <p className="font-bold text-danger text-2xl">{overdueDebtors.length}</p>
            </div>
            <div className="rounded-xl bg-danger-lt border border-red-200 p-3 text-center">
              <p className="text-ink-3 text-xs font-medium">Total Overdue</p>
              <p className="font-bold text-danger text-xl">{fmt.currency(totalOverdue)}</p>
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {overdueDebtors.sort((a, b) => b.amount - a.amount).map((d, i) => (
              <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg bg-slate-50 hover:bg-slate-100">
                <span className="text-ink text-sm font-medium truncate">{d.name}</span>
                <span className="text-danger text-sm font-bold shrink-0 ml-2">{fmt.currency(d.amount)}</span>
              </div>
            ))}
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={() => setShow(false)} className="btn-secondary flex-1">Dismiss</button>
            <button onClick={() => { setShow(false); setActiveTab('debtors') }} className="btn-primary flex-1">View Debtors</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function TabContent({ tab, isSuperAdmin }) {
  const map = {
    dashboard: <Dashboard />,
    inventory: <InventoryManagement />,
    sales:     <SalesTab />,
    debtors:   <DebtorsTab />,
    suppliers: <SuppliersTab />,
    aging:     <AgingReport />,
    ...(isSuperAdmin ? { accounts: <AccountsTab />, admin: <AdminLog /> } : {}),
  }
  return map[tab] || (
    <div className="flex-1 flex items-center justify-center p-8">
      <p className="text-ink-3 font-body">Tab not found</p>
    </div>
  )
}

export default function App() {
  const { user, loading, isSuperAdmin } = useAuth()
  const { activeTab } = useApp()

  if (loading) {
    return (
      <div className="min-h-screen bg-app-bg flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 bg-primary rounded-2xl flex items-center justify-center mb-4 mx-auto shadow-blue">
            <span className="text-white text-2xl">☸</span>
          </div>
          <div className="w-8 h-8 border-[3px] border-primary-md border-t-primary rounded-full animate-spin mx-auto" />
          <p className="text-ink-3 font-body text-sm mt-3">Loading…</p>
        </div>
      </div>
    )
  }

  if (!user) return <LoginPage />

  return (
    <div className="min-h-screen bg-app-bg flex flex-col">
      <OfflineBanner />
      <Header />
      <TabBar />
      {/* pb-24 clears the fixed bottom nav on mobile */}
      <main className="flex-1 pb-24 sm:pb-10">
        <TabContent tab={activeTab} isSuperAdmin={isSuperAdmin} />
      </main>
      <Toast />
      <OverdueAlert />
    </div>
  )
}
