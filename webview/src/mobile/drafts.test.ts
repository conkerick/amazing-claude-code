import { describe, expect, it } from 'vitest'
import { keepDraft, loadDrafts, MAX_KEPT_CHARS, type Drafts, type DraftStorage } from './drafts'
import type { PickedImage } from './images'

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
    keepDraft(drafts, 'a', { text: 'half a thought', images: [photo] }, page)
    keepDraft(drafts, 'b', words('another'), page)

    expect(drafts.get('a')).toEqual({ text: 'half a thought', images: [photo] })
    expect(drafts.get('b')).toEqual(words('another'))
  })

  it('comes back after a reload as words, without the photos and without what else the page keeps', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    page().setItem('acc-unconfirmed', '[]')
    keepDraft(drafts, 'a', { text: 'half a thought', images: [photo] }, page)
    keepDraft(drafts, 'b', { text: '', images: [photo] }, page)

    expect([...loadDrafts(page)]).toEqual([['a', words('half a thought')]])
  })

  it('leaves nothing behind once the field is empty, and the other fields alone', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('sent in a moment'), page)
    keepDraft(drafts, 'b', words('still being written'), page)
    keepDraft(drafts, 'a', words(''), page)

    expect([...drafts.keys()]).toEqual(['b'])
    expect([...loadDrafts(page).keys()]).toEqual(['b'])
  })

  it('does not fit without leaving its older words on the disk or taking another draft along', () => {
    const drafts: Drafts = new Map()
    const page = pageOf(40)
    keepDraft(drafts, 'a', words('short'), page)
    keepDraft(drafts, 'b', words('small'), page)
    keepDraft(drafts, 'a', words('long '.repeat(20)), page)

    expect(drafts.get('a')?.text).toBe('long '.repeat(20))
    expect([...loadDrafts(page)]).toEqual([['b', words('small')]])
  })

  it('stays on the disk when a photo joins it in a storage with no room left', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('written before'), page)
    const full = { ...page(), setItem: () => { throw new Error('QuotaExceededError') } }
    keepDraft(drafts, 'a', { text: 'written before', images: [photo] }, () => full)

    expect(loadDrafts(page).get('a')?.text).toBe('written before')
  })

  it('leaves the storage to the unconfirmed messages when it is enormous', () => {
    const drafts: Drafts = new Map()
    const page = pageOf()
    keepDraft(drafts, 'a', words('x'.repeat(MAX_KEPT_CHARS + 1)), page)

    expect(drafts.get('a')?.text.length).toBe(MAX_KEPT_CHARS + 1)
    expect(loadDrafts(page).size).toBe(0)
  })

  it('starts empty over a storage that is refused', () => {
    const refused = () => {
      throw new Error('SecurityError')
    }
    expect(loadDrafts(refused).size).toBe(0)
  })
})
