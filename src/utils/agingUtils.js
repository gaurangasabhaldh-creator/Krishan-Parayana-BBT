export const AGING_BUCKETS = [
  { key: 'days0_7',   label: '0–7 Days',   min: 0, max: 7,        color: '#4A7C59', textColor: 'text-success' },
  { key: 'days7_14',  label: '7–14 Days',  min: 8, max: 14,       color: '#EAB308', textColor: 'text-yellow-400' },
  { key: 'days14_30', label: '14–30 Days', min: 15, max: 30,      color: '#F97316', textColor: 'text-orange-400' },
  { key: 'days30plus', label: '30+ Days',  min: 31, max: Infinity, color: '#EF4444', textColor: 'text-red-400' },
]

export function computeAgingForDebtor(ledgerEntries) {
  const now = Date.now()
  const bills = []
  const openDebits = []

  for (const entry of ledgerEntries) {
    if (entry.type === 'debit' || entry.type === 'opening') {
      const entryDate = entry.date?.toDate ? entry.date.toDate() : new Date(entry.date)
      bills.push({
        id: entry.id,
        date: entryDate,
        amount: entry.amount,
        paid: entry.paidAmount || 0,
        outstanding: entry.amount - (entry.paidAmount || 0),
        days: Math.floor((now - entryDate.getTime()) / 86400000),
        billStatus: entry.billStatus || 'open',
      })
    }
  }

  const buckets = {}
  AGING_BUCKETS.forEach((b) => { buckets[b.key] = 0 })

  for (const bill of bills) {
    if (bill.outstanding <= 0) continue
    const bucket = AGING_BUCKETS.find((b) => bill.days >= b.min && bill.days <= b.max)
    if (bucket) buckets[bucket.key] += bill.outstanding
  }

  return { bills, buckets }
}

export function computeAgingReport(debtors, ledgerMap) {
  const report = []
  const totals = {}
  AGING_BUCKETS.forEach((b) => { totals[b.key] = 0 })
  let totalOutstanding = 0

  for (const debtor of debtors) {
    const entries = ledgerMap[debtor.id] || []
    const { bills, buckets } = computeAgingForDebtor(entries)
    const balance = debtor.currentBalance || 0
    if (balance <= 0) continue

    AGING_BUCKETS.forEach((b) => { totals[b.key] += buckets[b.key] })
    totalOutstanding += balance

    report.push({ debtor, bills, buckets, balance })
  }

  return { report, totals, totalOutstanding }
}

export function getBucketForDays(days) {
  return AGING_BUCKETS.find((b) => days >= b.min && days <= b.max)
}

export function shouldBlockCreditSale(buckets) {
  return (buckets.days30plus || 0) > 0
}

export function getCreditWarningLevel(buckets) {
  if (shouldBlockCreditSale(buckets)) return 'block'
  if ((buckets.days14_30 || 0) > 0) return 'orange'
  if ((buckets.days7_14 || 0) > 0) return 'yellow'
  return 'none'
}
