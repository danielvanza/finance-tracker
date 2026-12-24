import { api } from '../../api'
import { describeApiError } from '../../components/apiError'
import { useNotice } from '../../components/notice/useNotice'
import { plural } from '../../plural'
import type { Category, Transaction } from '../../types'
import { changesOf, putBack } from '../transactions/changes'

/**
 * Moves a sorted payment to another category and answers whether it moved. One line says where it went, with Undo, or
 * why it did not move; `onMoved` runs after a move and after its Undo.
 */
export function useMove(categories: Category[], onMoved: () => Promise<unknown>) {
  const notify = useNotice()
  return async (tx: Transaction, categoryId: number) => {
    if (categoryId === tx.category_id) return false
    try {
      const waiting = tx.categorised_by === 'ai' ? await api.getTransactions({ confirmed: 'false' }) : []
      const answered = await api.patchTransaction(tx.id, { category_id: categoryId })
      const changes = changesOf([tx, ...waiting], answered)
      const followed = changes.length - 1
      const undo = async () => {
        const back = await putBack(changes)
        await onMoved()
        if (back.length < changes.length) {
          return `${plural(changes.length - back.length, 'payment')} changed again since and stayed as it was.`
        }
      }
      void onMoved()
      const name = categories.find((c) => c.id === categoryId)?.name
      notify({ text: `${tx.description} moved to ${name}.${followed > 0 ? ` ${followed} more followed.` : ''}`, undo })
      return true
    } catch (e) {
      notify({ text: `${tx.description} did not move. ${describeApiError(e)}`, tone: 'error' })
      return false
    }
  }
}
