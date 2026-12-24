import { createContext, useContext } from 'react'

export interface Notice {
  text: string
  /** Puts it back: shows "Undo" for 8 seconds, then says "Undone.", or the string it resolves to. */
  undo?: () => Promise<unknown>
  /** One more button. */
  action?: { label: string; run: () => void }
  /** 'error' is announced as an alert and stays until it is dismissed or replaced. */
  tone?: 'error'
}

export const NoticeContext = createContext<(notice: Notice) => void>(() => {})

/** The function that shows one line above the chat button: what was saved, moved or removed, or a change that failed. */
export const useNotice = () => useContext(NoticeContext)
