import {
  collection, doc, addDoc, updateDoc, setDoc, getDocs, getDoc, deleteDoc,
  onSnapshot, serverTimestamp, query, orderBy, writeBatch
} from 'firebase/firestore'
import { accountService } from './accountService'

const strip = ({ id: _id, ...rest }) => rest
import { db } from './firebase'

const COL = 'debtors'

export const debtorService = {
  subscribe(callback, onError) {
    const q = query(collection(db, COL), orderBy('name'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('debtors subscribe:', err); callback([]); onError?.(err) }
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
      name: data.name,
      phone: data.phone,
      whatsapp: data.whatsapp || data.phone,
      reference: data.reference || '',
      teamName: data.teamName || '',
      notes: data.notes || '',
      openingBalance: Number(data.openingBalance) || 0,
      creditLimit: Number(data.creditLimit) || 0,
      currentBalance: 0,
      status: Number(data.openingBalance) > 0 ? 'active' : 'settled',
      createdAt: serverTimestamp(),
      createdBy: uid,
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

  async block(id, reason, adminUid) {
    return updateDoc(doc(db, COL, id), {
      status: 'blocked', blockedReason: reason,
      blockedAt: serverTimestamp(), blockedBy: adminUid,
    })
  },

  async unblock(id) {
    return updateDoc(doc(db, COL, id), { status: 'active', blockedReason: null })
  },

  subscribeLedger(debtorId, callback, onError) {
    const q = query(collection(db, COL, debtorId, 'ledger'), orderBy('date'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('ledger subscribe:', err); callback([]); onError?.(err) }
    )
  },

  async getLedger(debtorId) {
    try {
      const snap = await getDocs(query(collection(db, COL, debtorId, 'ledger'), orderBy('date')))
      return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
    } catch { return [] }
  },

  async addLedgerEntry(debtorId, entry) {
    const ledger = await this.getLedger(debtorId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    let runningBalance = lastBalance
    if (entry.type === 'debit' || entry.type === 'opening') runningBalance = lastBalance + entry.amount
    else if (entry.type === 'credit' || entry.type === 'write-off') runningBalance = lastBalance - entry.amount

    const entryRef = await addDoc(collection(db, COL, debtorId, 'ledger'), {
      ...entry, runningBalance,
      date: serverTimestamp(),
      ...(entry.type === 'debit' ? { billStatus: 'open', paidAmount: 0 } : {}),
    })
    const newStatus = runningBalance <= 0 ? (runningBalance < 0 ? 'credit' : 'settled') : 'active'
    await setDoc(doc(db, COL, debtorId), {
      status: newStatus, lastTransactionDate: serverTimestamp(), currentBalance: runningBalance,
    }, { merge: true })
    return entryRef
  },

  async receivePayment(debtorId, paymentData, uid) {
    return this.addLedgerEntry(debtorId, {
      type: 'credit',
      description: `Payment — ${paymentData.mode}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount: Number(paymentData.amount),
      paymentMode: paymentData.mode,
      paymentRef: paymentData.reference || '',
      enteredBy: uid,
    })
  },

  /**
   * Atomic batch helper: add a single ledger entry to the debtor inside a
   * caller-provided writeBatch. Returns the new running balance.
   * NOTE: getLedger is awaited *before* the batch is committed; do not call
   * twice for the same debtor in a single batch.
   */
  async addLedgerEntryToBatch(batch, debtorId, entry) {
    const ledger      = await this.getLedger(debtorId)
    const lastBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance || 0 : 0
    let running       = lastBalance
    if (entry.type === 'debit'  || entry.type === 'opening')  running = lastBalance + entry.amount
    if (entry.type === 'credit' || entry.type === 'write-off') running = lastBalance - entry.amount

    const entryRef = doc(collection(db, COL, debtorId, 'ledger'))
    batch.set(entryRef, {
      ...entry, runningBalance: running, date: serverTimestamp(),
      ...(entry.type === 'debit' ? { billStatus: 'open', paidAmount: 0 } : {}),
    })
    const newStatus = running <= 0 ? (running < 0 ? 'credit' : 'settled') : 'active'
    batch.set(doc(db, COL, debtorId), {
      status: newStatus, lastTransactionDate: serverTimestamp(), currentBalance: running,
    }, { merge: true })
    return running
  },

  /**
   * Receive a payment AND post the corresponding `in` entry to the chosen
   * Cash/Bank/UPI account — both writes happen atomically in one batch.
   * If accountId is null, falls back to old behaviour (no account leg).
   */
  async receivePaymentWithAccount(debtorId, accountId, paymentData, uid) {
    if (!accountId) return this.receivePayment(debtorId, paymentData, uid)
    const batch  = writeBatch(db)
    const amount = Number(paymentData.amount)
    await this.addLedgerEntryToBatch(batch, debtorId, {
      type: 'credit',
      description: `Payment — ${paymentData.mode}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount,
      paymentMode: paymentData.mode,
      paymentRef:  paymentData.reference || '',
      accountId,
      enteredBy:   uid,
    })
    await accountService.addEntryToBatch(batch, accountId, {
      direction: 'in',
      description: `Receipt from debtor — ${paymentData.debtorName || debtorId}${paymentData.reference ? ` (Ref: ${paymentData.reference})` : ''}`,
      amount,
      relatedDebtorId: debtorId,
      paymentMode: paymentData.mode,
      enteredBy:   uid,
    })
    await batch.commit()
  },

  subscribeCallingLog(debtorId, callback, onError) {
    const q = query(collection(db, COL, debtorId, 'callingLog'), orderBy('date', 'desc'))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('callingLog subscribe:', err); callback([]); onError?.(err) }
    )
  },

  async addCallingLog(debtorId, logData, uid) {
    return addDoc(collection(db, COL, debtorId, 'callingLog'), {
      ...logData, date: serverTimestamp(), enteredBy: uid,
    })
  },

  async writeOff(debtorId, reason, amount, uid) {
    await this.addLedgerEntry(debtorId, {
      type: 'write-off', description: `Write-off: ${reason}`, amount, enteredBy: uid,
    })
    await addDoc(collection(db, 'writeoffs'), {
      debtorId, reason, amount, date: serverTimestamp(), adminUid: uid,
    })
  },

  async updateDirectoryCache(debtorId, profileData) {
    return updateDoc(doc(db, COL, debtorId), {
      directoryCache: profileData, directoryCacheUpdatedAt: serverTimestamp(),
    })
  },
}
