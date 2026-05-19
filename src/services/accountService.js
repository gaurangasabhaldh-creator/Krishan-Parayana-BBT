import {
  collection, doc, addDoc, setDoc, getDocs, getDoc, deleteDoc,
  onSnapshot, serverTimestamp, query, orderBy,
} from 'firebase/firestore'
import { db } from './firebase'

const COL = 'accounts'

/**
 * Account types: 'cash' | 'bank' | 'upi' | 'wallet'
 * direction on ledger entry: 'in' (money received) | 'out' (money paid out)
 */
const DEFAULT_ACCOUNTS = [
  { id: 'cash-in-hand',  name: 'Cash in Hand', type: 'cash', icon: '💵', order: 1 },
  { id: 'bank-primary',  name: 'Bank',         type: 'bank', icon: '🏦', order: 2 },
  { id: 'upi-wallet',    name: 'UPI / Wallet', type: 'upi',  icon: '📱', order: 3 },
]

export const accountService = {
  subscribe(callback, onError) {
    const q = query(collection(db, COL), orderBy('order'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('accounts subscribe:', err); callback([]); onError?.(err) }
    )
  },

  async getAll() {
    const snap = await getDocs(query(collection(db, COL), orderBy('order')))
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
  },

  async getById(id) {
    const snap = await getDoc(doc(db, COL, id))
    return snap.exists() ? { ...snap.data(), id: snap.id } : null
  },

  /**
   * Seed default accounts if the collection is empty. Safe to call every app load.
   */
  async ensureDefaults() {
    const existing = await this.getAll()
    if (existing.length > 0) return existing
    for (const acct of DEFAULT_ACCOUNTS) {
      await setDoc(doc(db, COL, acct.id), {
        name: acct.name, type: acct.type, icon: acct.icon, order: acct.order,
        openingBalance: 0, currentBalance: 0,
        status: 'active', createdAt: serverTimestamp(),
      }, { merge: true })
    }
    return DEFAULT_ACCOUNTS
  },

  async add(data, uid) {
    return addDoc(collection(db, COL), {
      name: data.name, type: data.type || 'cash', icon: data.icon || '💰',
      order: Number(data.order) || 99,
      openingBalance: Number(data.openingBalance) || 0,
      currentBalance: Number(data.openingBalance) || 0,
      status: 'active', createdAt: serverTimestamp(), createdBy: uid,
    })
  },

  async update(id, data) {
    return setDoc(doc(db, COL, id), { ...data, updatedAt: serverTimestamp() }, { merge: true })
  },

  subscribeLedger(accountId, callback, onError) {
    const q = query(collection(db, COL, accountId, 'ledger'), orderBy('date'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('account ledger:', err); callback([]); onError?.(err) }
    )
  },

  async getLedger(accountId) {
    try {
      const snap = await getDocs(query(collection(db, COL, accountId, 'ledger'), orderBy('date')))
      return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
    } catch { return [] }
  },

  /**
   * Standalone: add an entry & update currentBalance. Use when not in a batch.
   * direction: 'in' (money received → balance up) | 'out' (paid → balance down)
   */
  async addEntry(accountId, entry) {
    const ledger      = await this.getLedger(accountId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    const delta       = entry.direction === 'in' ? entry.amount : -entry.amount
    const running     = lastBalance + delta

    const ref = await addDoc(collection(db, COL, accountId, 'ledger'), {
      ...entry, runningBalance: running, date: serverTimestamp(),
    })
    await setDoc(doc(db, COL, accountId), {
      currentBalance: running, lastTransactionDate: serverTimestamp(),
    }, { merge: true })
    return ref
  },

  /**
   * Batch version — caller provides writeBatch, we add the ledger entry doc
   * and the parent account balance update. Returns the new running balance.
   */
  async addEntryToBatch(batch, accountId, entry) {
    const ledger      = await this.getLedger(accountId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    const delta       = entry.direction === 'in' ? entry.amount : -entry.amount
    const running     = lastBalance + delta

    const entryRef = doc(collection(db, COL, accountId, 'ledger'))
    batch.set(entryRef, { ...entry, runningBalance: running, date: serverTimestamp() })
    batch.set(doc(db, COL, accountId), {
      currentBalance: running, lastTransactionDate: serverTimestamp(),
    }, { merge: true })
    return running
  },

  async delete(id) {
    return deleteDoc(doc(db, COL, id))
  },
}

/* Convenience: map a payment-mode string to a default account id. */
export function modeToAccountId(mode) {
  const m = (mode || '').toLowerCase()
  if (m.includes('upi') || m.includes('wallet')) return 'upi-wallet'
  if (m.includes('bank') || m.includes('cheque') || m.includes('neft') || m.includes('rtgs')) return 'bank-primary'
  return 'cash-in-hand' // default for Cash / Other
}
