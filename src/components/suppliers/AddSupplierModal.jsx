import { useState, useEffect } from 'react'
import Modal from '../common/Modal'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { supplierService } from '../../services/supplierService'

const EMPTY = { name: '', phone: '', gstin: '', address: '', notes: '', openingBalance: '' }

export default function AddSupplierModal({ isOpen, onClose, editSupplier = null }) {
  const { user, isSuperAdmin } = useAuth()
  const { showToast } = useApp()
  const isEdit = !!editSupplier

  const [form,    setForm]    = useState(EMPTY)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (editSupplier) {
      setForm({
        ...EMPTY, ...editSupplier,
        openingBalance: editSupplier.openingBalance ?? '',
      })
    } else setForm(EMPTY)
  }, [editSupplier, isOpen])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const handleSubmit = async () => {
    if (!form.name.trim()) { showToast('Supplier name required', 'error'); return }
    setLoading(true)
    try {
      if (isEdit) {
        await supplierService.update(editSupplier.id, {
          name: form.name.trim(),
          phone: form.phone.trim(),
          gstin: form.gstin.trim(),
          address: form.address.trim(),
          notes: form.notes.trim(),
        })
        showToast(`${form.name} updated`, 'success')
      } else {
        await supplierService.add(form, user.uid)
        showToast(`${form.name} added`, 'success')
      }
      setForm(EMPTY)
      onClose()
    } catch (err) { showToast(err.message || 'Failed', 'error') }
    finally { setLoading(false) }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Edit Supplier' : 'Add Supplier'} size="md"
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSubmit} disabled={loading} className="btn-primary">
            {loading ? 'Saving…' : isEdit ? 'Update' : 'Add Supplier'}
          </button>
        </>
      }>
      <div className="space-y-3">
        <div>
          <label className="label">Supplier Name *</label>
          <input value={form.name} onChange={(e) => set('name', e.target.value)}
            className="input-field" placeholder="e.g. ISKCON BBT, Hare Krishna Stores" autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Phone</label>
            <input type="tel" value={form.phone}
              onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="input-field" placeholder="Optional" />
          </div>
          <div>
            <label className="label">GSTIN</label>
            <input value={form.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())}
              className="input-field" placeholder="Optional" maxLength={15} />
          </div>
        </div>
        <div>
          <label className="label">Address</label>
          <input value={form.address} onChange={(e) => set('address', e.target.value)}
            className="input-field" placeholder="Optional" />
        </div>
        <div>
          <label className="label">Notes</label>
          <input value={form.notes} onChange={(e) => set('notes', e.target.value)}
            className="input-field" placeholder="Optional" />
        </div>
        {!isEdit && isSuperAdmin && (
          <div>
            <label className="label">Opening Balance (₹) <span className="text-ink-4 font-normal">— amount currently owed to this supplier</span></label>
            <input type="number" value={form.openingBalance}
              onChange={(e) => set('openingBalance', e.target.value)}
              onFocus={(e) => e.target.select()}
              className="input-field" min={0} placeholder="0" />
            <p className="text-ink-4 text-xs mt-1">Leave 0 if you don't owe them anything yet.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}
