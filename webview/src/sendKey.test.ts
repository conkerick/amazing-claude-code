import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterAction, normalizeSendKey, onComputer, remoteEnterAction, remoteSendKey } from './sendKey'

const press = (keys: Partial<{ shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }> = {}) => ({
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  ...keys,
})

describe('normalizeSendKey', () => {
  it('takes anything unknown for Enter - that is what the panel has always done', () => {
    expect(normalizeSendKey(undefined)).toBe('enter')
    expect(normalizeSendKey('')).toBe('enter')
    expect(normalizeSendKey('shiftEnter')).toBe('enter')
    expect(normalizeSendKey('modEnter')).toBe('modEnter')
  })
})

describe('remoteSendKey', () => {
  it('lets a bare Enter send only on a computer, and only where the desk says so', () => {
    expect(remoteSendKey('enter', true)).toBe('enter')
    expect(remoteSendKey('modEnter', true)).toBe('modEnter')
    expect(remoteSendKey('enter', false)).toBe('modEnter')
  })

  it('keeps Enter for a new line while the desk has not said - a plugin older than the page never does', () => {
    expect(remoteSendKey(undefined, true)).toBe('modEnter')
  })
})

describe('onComputer', () => {
  afterEach(() => vi.unstubAllGlobals())

  const page = (pointer: boolean, userAgent: string) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: pointer }) })
    vi.stubGlobal('navigator', { userAgent })
    return onComputer()
  }

  it('goes by the pointer, and never takes an Android for a computer', () => {
    expect(page(true, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(true)
    expect(page(false, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false)
    expect(page(true, 'Mozilla/5.0 (Linux; Android 14; SM-S928B)')).toBe(false)
  })
})

describe('remoteEnterAction', () => {
  it('gives a bare Enter to the open list on a computer, whichever key sends', () => {
    expect(remoteEnterAction('enter', true, true, press())).toBe('pick')
    expect(remoteEnterAction('modEnter', true, true, press())).toBe('pick')
    expect(remoteEnterAction(undefined, true, true, press())).toBe('pick')
    // With Shift as well, as in the panel.
    expect(remoteEnterAction('modEnter', true, true, press({ shiftKey: true }))).toBe('pick')
  })

  it('sends over an open list with the modifier held', () => {
    expect(remoteEnterAction('enter', true, true, press({ ctrlKey: true }))).toBe('send')
    expect(remoteEnterAction('modEnter', true, true, press({ metaKey: true }))).toBe('send')
  })

  it('goes by the setting once there is nothing to pick', () => {
    expect(remoteEnterAction('enter', true, false, press())).toBe('send')
    expect(remoteEnterAction('modEnter', true, false, press())).toBe('newline')
  })

  it('leaves Enter on a phone alone, list or no list', () => {
    expect(remoteEnterAction('enter', false, true, press())).toBe('newline')
    expect(remoteEnterAction('enter', false, false, press())).toBe('newline')
  })
})

describe('enterAction with Enter sending', () => {
  it('sends on a bare Enter', () => {
    expect(enterAction('enter', press())).toBe('send')
  })

  it('breaks the line on Shift+Enter', () => {
    expect(enterAction('enter', press({ shiftKey: true }))).toBe('newline')
  })

  it('sends on Cmd/Ctrl+Enter too - the other half of the setting is bound to it', () => {
    expect(enterAction('enter', press({ metaKey: true }))).toBe('send')
    expect(enterAction('enter', press({ ctrlKey: true }))).toBe('send')
    expect(enterAction('enter', press({ ctrlKey: true, shiftKey: true }))).toBe('send')
  })
})

describe('enterAction with Cmd/Ctrl+Enter sending', () => {
  it('sends only with the modifier held', () => {
    expect(enterAction('modEnter', press({ metaKey: true }))).toBe('send')
    expect(enterAction('modEnter', press({ ctrlKey: true }))).toBe('send')
  })

  it('breaks the line on every other Enter, Shift included', () => {
    expect(enterAction('modEnter', press())).toBe('newline')
    expect(enterAction('modEnter', press({ shiftKey: true }))).toBe('newline')
  })
})
