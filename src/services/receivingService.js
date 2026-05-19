import {
  collection, doc, addDoc, setDoc, onSnapshot, serverTimestamp,
  query, orderBy, limit, increment, writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import { supplierService } from './supplierService'

const COL = 'receiving'
let rcvCounter = 0

export const receivingService = {
  subscribe(callback, onError) {
    const q = query(collection(db, COL), orderBy('date', 'desc'), limit(100))
    return onSnapshot(
      q,
      (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => { console.error('receiving subscribe:', err); callback([]); onError?.(err) }
    )
  },

  /**
   * Record a stock receipt. If `supplierId` is provided, the receipt becomes a
   * proper Purchase Voucher — stock increment, receiving doc and supplier
   * ledger entry (type=debit) are all written in a single Firestore batch so
   * they cannot diverge. If `supplierId` is missing (legacy free-text supplier
   * name only), only stock + receiving doc are written.
   */
  async record(data, uid, displayName) {
    const refNo     = `RCV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(++rcvCounter).padStart(3, '0')}`
    const totalCost = Number(data.qtyReceived) * Number(data.costPerUnit || 0)
    const batch     = writeBatch(db)

    // 1. Increment inventory stock (merge so legacy non-existent docs are also handled)
    batch.set(doc(db, 'inventory', data.itemId), {
      qty: increment(Number(data.qtyReceived)), updatedAt: serverTimestamp(),
    }, { merge: true })

    // 2. Receiving doc
    const rcvRef = doc(collection(db, COL))
    batch.set(rcvRef, {
      refNo,
      date: serverTimestamp(),
      itemId:      data.itemId,
      itemName:    data.itemName,
      qtyReceived: Number(data.qtyReceived),
      costPerUnit: Number(data.costPerUnit || 0),
      totalCost,
      supplierId:  data.supplierId || null,
      supplier:    data.supplier || '',
      invoiceRef:  data.invoiceRef || '',
      notes:       data.notes || '',
      receivedBy:  `${uid}|${displayName}`,
    })

    // 3. If supplier linked AND total cost > 0 — post Purchase Voucher to supplier ledger
    if (data.supplierId && totalCost > 0) {
      await supplierService.addLedgerEntryToBatch(batch, data.supplierId, {
        type: 'debit',
        description: `Purchase: ${data.qtyReceived} × ${data.itemName}${data.invoiceRef ? ` (Inv ${data.invoiceRef})` : ''}`,
        amount: totalCost,
        relatedReceivingId: rcvRef.id,
        enteredBy: uid,
      })
    }

    await batch.commit()
    return rcvRef
  },
}
