import { createContext, useContext } from 'react'

/**
 * Whether the row under a finished turn says what it spent (see feed/turnSpend.ts), as the desk has chosen.
 *
 * A context rather than a prop: the row is a leaf of the feed, and the desk and the phone draw the same one.
 */
export const TurnSpendContext = createContext(false)

export const useTurnSpend = (): boolean => useContext(TurnSpendContext)
