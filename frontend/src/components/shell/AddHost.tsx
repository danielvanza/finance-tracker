import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import { formatCents } from '../../money'
import type { Transaction } from '../../types'
import AddTransactionModal from '../AddTransactionModal'
import { useNotice } from '../notice/useNotice'
import './shell-add.css'

/** The add form, opened from any page, and one line with Undo for each payment it adds. */
export default function AddHost({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const notify = useNotice()
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() })

  const saved = (added: Transaction) => {
    qc.invalidateQueries()
    notify({
      text: ['Added', added.description, formatCents(added.amount_cents), added.category_name]
        .filter(Boolean)
        .join(' · '),
      undo: async () => {
        await api.deleteTransaction(added.id)
        qc.invalidateQueries()
      },
    })
  }

  return open && <AddTransactionModal categories={categories} onClose={onClose} onSaved={saved} />
}
