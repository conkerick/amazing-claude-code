import { describe, expect, it } from 'vitest'
import { forgetDrafts, keepDraft, KEPT_MS, loadDrafts, MAX_KEPT_CHARS, type Drafts, type DraftStorage } from './drafts'
import type { PickedImage } from './images'

const NOW = 1_000_000_000_000

const photo: PickedImage = { id: 'p-1', name: 'shot', dataUrl: 'data:image/jpeg;base64,AAAA', weight: 4 }

/** A page's storage with room for [room] characters in all. */
const pageOf = (room = Infinity) => {
  const kept = new Map<string, string>()
  const storage: DraftStorage = {
    get length() {
      return kept.size
    },
    key: (at) => [...kept.keys()][at] ?? null,
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, value) => {
      const others = [...kept].reduce((sum, [one, held]) => (one === name ? sum : sum + held.length), 0)
      if (others + value.length > room) throw new Error('QuotaExceededError')
      kept.set(name, value)
    },
    removeItem: (name) => void kept.delete(name),
  }
  return () => storage
}

const words = (text: string) => ({ text, images: [] })

describe('what is written in a field and not sent', () => {
  it('is kept by conversation, photos included, for as long as the page lives', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', { text: 'half a thought', images: [photo] }, NOW, page)
    keepDraft(drafts, 'b', words('another'), NOW, page)

    expect(drafts.get('a')).toEqual({ text: 'half a thought', images: [photo] })
    expect(drafts.get('b')).toEqual(words('another'))
  })

  it('comes back after a reload as words, without the photos and without what else the page keeps', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    page().setItem('acc-unconfirmed', '[]')
    keepDraft(drafts, 'a', { text: 'half a thought', images: [photo] }, NOW, page)
    keepDraft(drafts, 'b', { text: '', images: [photo] }, NOW, page)

    expect([...loadDrafts(NOW, page)]).toEqual([['a', words('half a thought')]])
  })

  it('leaves nothing behind once the field is empty, and the other fields alone', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('sent in a moment'), NOW, page)
    keepDraft(drafts, 'b', words('still being written'), NOW, page)
    keepDraft(drafts, 'a', words(''), NOW, page)

    expect([...drafts.keys()]).toEqual(['b'])
    expect([...loadDrafts(NOW, page).keys()]).toEqual(['b'])
  })

  it('does not fit without leaving its older words on the disk or taking another draft along', () => {
    const drafts: Drafts = new Map()
    const page = pageOf(100)
    keepDraft(drafts, 'a', words('short'), NOW, page)
    keepDraft(drafts, 'b', words('small'), NOW, page)
    keepDraft(drafts, 'a', words('long '.repeat(20)), NOW, page)

    expect(drafts.get('a')?.text).toBe('long '.repeat(20))
    expect([...loadDrafts(NOW, page)]).toEqual([['b', words('small')]])
  })

  it('stays on the disk when a photo joins it in a storage with no room left', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('written before'), NOW, page)
    const full = { ...page(), setItem: () => { throw new Error('QuotaExceededError') } }
    keepDraft(drafts, 'a', { text: 'written before', images: [photo] }, NOW, () => full)

    expect(loadDrafts(NOW, page).get('a')?.text).toBe('written before')
  })

  it('stays in memory only when it is enormous', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('x'.repeat(MAX_KEPT_CHARS + 1)), NOW, page)

    expect(drafts.get('a')?.text.length).toBe(MAX_KEPT_CHARS + 1)
    expect(loadDrafts(NOW, page).size).toBe(0)
  })

  it('goes from the storage too after two weeks of nobody touching it', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'old', words('forgotten'), NOW, page)
    keepDraft(drafts, 'new', words('a moment younger'), NOW + 1, page)

    expect([...loadDrafts(NOW + KEPT_MS, page).keys()]).toEqual(['new'])
    expect(page().length).toBe(1)
  })

  it('goes with the IDE it was written to, whichever window wrote it', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'one:project:main', words('here'), NOW, page)
    keepDraft(drafts, 'oneself:project:main', words('another IDE'), NOW, page)
    keepDraft(new Map(), 'one:project:tab', words('in the other window'), NOW, page)
    forgetDrafts(drafts, 'one', page)

    expect([...drafts.keys()]).toEqual(['oneself:project:main'])
    expect([...loadDrafts(NOW, page).keys()]).toEqual(['oneself:project:main'])
  })

  it('is not made out of something else kept under its name', () => {
    const page = pageOf()
    for (const [at, raw] of ['bare words', 'null', '[]', '{"text":1,"at":1}', '{"text":"no time"}'].entries()) {
      page().setItem(`acc-draft:${at}`, raw)
    }
    expect(loadDrafts(NOW, page).size).toBe(0)
    expect(page().length).toBe(0)
  })

  it('starts empty over a storage that is refused', () => {
    const refused = () => {
      throw new Error('SecurityError')
    }
    expect(loadDrafts(NOW, refused).size).toBe(0)
  })
})
