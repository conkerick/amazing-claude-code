import type { PickedImage } from './images'

/**
 * What is written in each field and not sent yet, by the conversation or the run the field belongs to.
 *
 * A phone shows one screen at a time, and every one of them takes the field down: going to another
 * conversation for a line to copy used to cost whatever had been written before it.
 *
 * A Map the fields write into rather than state of the application: as state, every letter would repaint
 * the whole feed above the field.
 */
export interface Draft {
  text: string
  images: PickedImage[]
}

export type Drafts = Map<string, Draft>

/** Where the words are kept between two lives of the page - the browser's local storage, unless a test says otherwise. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const pageStorage = (): DraftStorage => window.localStorage

const PREFIX = 'acc-draft:'

/** Longer than this stays in memory only: it is written out whole at every letter, into about five megabytes for all. */
export const MAX_KEPT_CHARS = 100_000

/** How long a draft nobody touches is kept - as long as the desk keeps the pictures of its own (see PastedFiles). */
export const KEPT_MS = 14 * 24 * 60 * 60 * 1000

/** The words of one kept draft, or nothing when it is too old or is not a draft at all. */
const wordsOf = (raw: string | null, now: number): string => {
  try {
    const kept = JSON.parse(raw ?? '') as { text?: unknown; at?: unknown } | null
    return typeof kept?.text === 'string' && typeof kept.at === 'number' && now - kept.at < KEPT_MS ? kept.text : ''
  } catch {
    return ''
  }
}

/** The names of all the kept drafts, as a list of its own: removing one from the storage moves the rest. */
const namesIn = (kept: DraftStorage): string[] =>
  Array.from({ length: kept.length }, (_, at) => kept.key(at) ?? '').filter((name) => name.startsWith(PREFIX))

/** What was being written when the page was last alive - see [keepDraft]. What is too old goes from the storage. */
export const loadDrafts = (now: number, storage: () => DraftStorage = pageStorage): Drafts => {
  const drafts: Drafts = new Map()
  try {
    const kept = storage()
    for (const name of namesIn(kept)) {
      const text = wordsOf(kept.getItem(name), now)
      if (text === '') kept.removeItem(name)
      else drafts.set(name.slice(PREFIX.length), { text, images: [] })
    }
  } catch {
    // Storage refused: the fields start empty.
  }
  return drafts
}

/**
 * Keep what one field holds now; an empty field leaves nothing behind.
 *
 * The words also go into the browser's local storage, which outlives the page and the closing of the
 * application, as the desk's own drafts outlive the IDE. The photos stay in memory: they are megabytes. Each
 * draft under a name of its own, so that one that does not fit takes no other with it.
 */
export const keepDraft = (
  drafts: Drafts,
  key: string,
  draft: Draft,
  now: number,
  storage: () => DraftStorage = pageStorage,
): void => {
  const before = drafts.get(key)?.text ?? ''
  if (draft.text === '' && draft.images.length === 0) drafts.delete(key)
  else drafts.set(key, draft)
  if (draft.text === before) return

  try {
    const kept = storage()
    // Removed first: a write that does not fit would leave the previous words, and a message already sent
    // would come back into the field after a reload.
    kept.removeItem(PREFIX + key)
    if (draft.text !== '' && draft.text.length <= MAX_KEPT_CHARS) {
      kept.setItem(PREFIX + key, JSON.stringify({ text: draft.text, at: now }))
    }
  } catch {
    // Storage full or refused: the draft lives for as long as the page does.
  }
}

/** Drop everything written to one IDE - it has been forgotten, and its conversations with it. */
export const forgetDrafts = (drafts: Drafts, agentId: string, storage: () => DraftStorage = pageStorage): void => {
  for (const key of drafts.keys()) {
    if (key.startsWith(`${agentId}:`)) drafts.delete(key)
  }

  try {
    // By the storage's own list: another window may have written there since this page read it.
    const kept = storage()
    for (const name of namesIn(kept)) {
      if (name.startsWith(`${PREFIX}${agentId}:`)) kept.removeItem(name)
    }
  } catch {
    // Storage refused: nothing was kept there.
  }
}
