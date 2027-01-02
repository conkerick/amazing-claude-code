import { afterEach, describe, expect, it, vi } from 'vitest'
import { pastedFiles, saysNotPicture } from './images'

afterEach(() => vi.unstubAllGlobals())

const file = (name: string, type: string) => new File(['bytes'], name, { type })

/** What a paste brings. The tests have no DOM, so the words of the HTML are read by dropping its tags. */
const clipboard = (files: File[], html = '') => {
  vi.stubGlobal(
    'DOMParser',
    class {
      parseFromString = (source: string) => ({ body: { textContent: source.replace(/<[^>]*>/g, '') } })
    },
  )
  return { files: files as unknown as FileList, getData: (type: string) => (type === 'text/html' ? html : 'name.png') }
}

describe('pastedFiles', () => {
  const shot = file('image.png', 'image/png')

  it('leaves a paste without files to the field', () => {
    expect(pastedFiles(clipboard([], '<b>words</b>'))).toBeNull()
  })

  it('takes a screenshot, and a picture that comes with nothing but its address', () => {
    expect(pastedFiles(clipboard([shot]))).toEqual([shot])
    expect(pastedFiles(clipboard([shot], '<img src="https://example.com/a.png">\n'))).toEqual([shot])
  })

  it('leaves cells copied out of a spreadsheet to the field, though a picture of them comes along', () => {
    expect(pastedFiles(clipboard([shot], '<table><tr><td>42</td></tr></table>'))).toBeNull()
  })
})

describe('saysNotPicture', () => {
  it('goes by the type the file names', () => {
    expect(saysNotPicture(file('plan.pdf', 'application/pdf'))).toBe(true)
    expect(saysNotPicture(file('shot.png', 'image/png'))).toBe(false)
  })

  it('lets a file that names none be tried', () => {
    expect(saysNotPicture(file('photo', ''))).toBe(false)
  })
})
