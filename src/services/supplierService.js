import {
  collection, doc, addDoc, setDoc, getDocs, getDoc, deleteDoc,
  onSnapshot, serverTimestamp, query, orderBy, writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import { accountService } from './accountService'

const COL = 'suppliers'
const strip = ({ id: _id, ...rest }) => rest

export const supplierService = {
  subscribe(callback, onError) {
    const q = query(collection(db, COL), orderBy('name'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('suppliers subscribe:', err); callback([]); onError?.(err) }
    )
  },

  async getAll() {
    const snap = await getDocs(query(collection(db, COL), orderBy('name')))
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
  },

  async getById(id) {
    const snap = await getDoc(doc(db, COL, id))
    return snap.exists() ? { ...snap.data(), id: snap.id } : null
  },

  async add(data, uid) {
    const docRef = await addDoc(collection(db, COL), {
      name:           data.name,
      phone:          data.phone || '',
      gstin:          data.gstin || '',
      address:        data.address || '',
      notes:          data.notes || '',
      openingBalance: Number(data.openingBalance) || 0,
      currentBalance: 0,
      status:         Number(data.openingBalance) > 0 ? 'active' : 'settled',
      createdAt:      serverTimestamp(),
      createdBy:      uid,
      lastTransactionDate: null,
    })
    if (data.openingBalance && Number(data.openingBalance) > 0) {
      await this.addLedgerEntry(docRef.id, {
        type: 'opening', description: 'Opening Balance',
        amount: Number(data.openingBalance), enteredBy: uid,
      })
    }
    return docRef
  },

  async update(id, data) {
    return setDoc(doc(db, COL, id), { ...strip(data), updatedAt: serverTimestamp() }, { merge: true })
  },

  async delete(id) {
    return deleteDoc(doc(db, COL, id))
  },

  subscribeLedger(supplierId, callback, onError) {
    const q = query(collection(db, COL, supplierId, 'ledger'), orderBy('date'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('supplier ledger subscribe:', err); callback([]); onError?.(err) }
    )
  },

  async getLedger(supplierId) {
    try {
      const snap = await getDocs(query(collection(db, COL, supplierId, 'ledger'), orderBy('date')))
      return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
    } catch { return [] }
  },

  /**
   * Add a single ledger entry. Recomputes running balance and updates supplier
   * doc (currentBalance, status, lastTransactionDate). Use for standalone writes.
   *
   * Ledger types:
   *   'opening'   — opening balance owed (Cr — we owe)
   *   'debit'     — purchase (Cr — we owe more)
   *   'credit'    — payment to supplier (Dr — we owe less)
   *   'write-off' — write-off / discount received (Dr)
   */
  async addLedgerEntry(supplierId, entry) {
    const ledger      = await this.getLedger(supplierId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    let running       = lastBalance
    if (entry.type === 'debit'  || entry.type === 'opening')  running = lastBalance + entry.amount
    if (entry.type === 'credit' || entry.type === 'write-off') running = lastBalance - entry.amount

    const ref = await addDoc(collection(db, COL, supplierId, 'ledger'), {
      ...entry, runningBalance: running, date: serverTimestamp(),
    })

    const newStatus = running <= 0 ? (running < 0 ? 'advance' : 'settled') : 'active'
    await setDoc(doc(db, COL, supplierId), {
      status: newStatus, lastTransactionDate: serverTimestamp(), currentBalance: running,
    }, { merge: true })
    return ref
  },

  /**
   * Atomic version — for use inside Firestore writeBatch. Caller is responsible
   * for: (a) creating the batch, (b) committing it, (c) passing the most
   * recent running balance (we re-read it here for safety).
   * Returns the new running balance.
   */
  async addLedgerEntryToBatch(batch, supplierId, entry) {
    const ledger      = await this.getLedger(supplierId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    let running       = lastBalance
    if (entry.type === 'debit'  || entry.type === 'opening')  running = lastBalance + entry.amount
    if (entry.type === 'credit' || entry.type === 'write-off') running = lastBalance - entry.amount

    const entryRef = doc(collection(db, COL, supplierId, 'ledger'))
    batch.set(entryRef, { ...entry, runningBalance: running, date: serverTimestamp() })

    const newStatus = running <= 0 ? (running < 0 ? 'advance' : 'settled') : 'active'
    batch.set(doc(db, COL, supplierId), {
      status: newStatus, lastTransactionDate: serverTimestamp(), currentBalance: running,
    }, { merge: true })
    return running
  },

  async payToSupplier(supplierId, paymentData, uid) {
    return this.addLedgerEntry(supplierId, {
      type: 'credit',
      description: `Payment — ${paymentData.mode}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount: Number(paymentData.amount),
      paymentMode: paymentData.mode,
      paymentRef: paymentData.reference || '',
      enteredBy: uid,
    })
  },

  /**
   * Pay supplier AND post `out` entry to the chosen Cash/Bank/UPI account —
   * atomic via one writeBatch.
   */
  async payToSupplierWithAccount(supplierId, accountId, paymentData, uid) {
    if (!accountId) return this.payToSupplier(supplierId, paymentData, uid)
    const batch  = writeBatch(db)
    const amount = Number(paymentData.amount)
    await this.addLedgerEntryToBatch(batch, supplierId, {
      type: 'credit',
      description: `Payment — ${paymentData.mode}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount,
      paymentMode: paymentData.mode,
      paymentRef:  paymentData.reference || '',
      accountId,
      enteredBy: uid,
    })
    await accountService.addEntryToBatch(batch, accountId, {
      direction: 'out',
      description: `Paid supplier — ${paymentData.supplierName || supplierId}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount,
      relatedSupplierId: supplierId,
      paymentMode: paymentData.mode,
      enteredBy:   uid,
    })
    await batch.commit()
  },
}
