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

/** Where the words are kept between two lives of the page - its own session storage, unless a test says otherwise. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const pageStorage = (): DraftStorage => window.sessionStorage

const PREFIX = 'acc-draft:'

/** Longer than this stays in memory only: the storage is about five megabytes, shared with the outbox. */
export const MAX_KEPT_CHARS = 100_000

/** What was being written when the page was last alive - see [keepDraft]. */
export const loadDrafts = (storage: () => DraftStorage = pageStorage): Drafts => {
  const drafts: Drafts = new Map()
  try {
    const kept = storage()
    for (let at = 0; at < kept.length; at += 1) {
      const name = kept.key(at)
      if (name?.startsWith(PREFIX)) drafts.set(name.slice(PREFIX.length), { text: kept.getItem(name) ?? '', images: [] })
    }
  } catch {
    // Storage refused: the fields start empty.
  }
  return drafts
}

/**
 * Keep what one field holds now; an empty field leaves nothing behind.
 *
 * The words also go into the page's session storage: a phone throws the page out while the person is in
 * another application. The photos stay in memory - they are megabytes, and that storage is what the
 * unconfirmed messages live in (see outbox.ts). Each draft under a name of its own, so that one that does
 * not fit takes no other with it.
 */
export const keepDraft = (
  drafts: Drafts,
  key: string,
  draft: Draft,
  storage: () => DraftStorage = pageStorage,
): void => {
  const before = drafts.get(key)?.text ?? ''
  if (draft.text === '' && draft.images.length === 0) drafts.delete(key)
  else drafts.set(key, draft)
  if (draft.text === before) return

  try {
    // Removed first: a write that does not fit would leave the previous words, and a message already sent
    // would come back into the field after a reload.
    storage().removeItem(PREFIX + key)
    if (draft.text !== '' && draft.text.length <= MAX_KEPT_CHARS) storage().setItem(PREFIX + key, draft.text)
  } catch {
    // Storage full or refused: the draft lives for as long as the page does.
  }
}
