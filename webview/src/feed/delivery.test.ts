import { describe, expect, it } from 'vitest'
import { isCommand, waitsForTheTurn } from './delivery'

describe('waitsForTheTurn', () => {
  it('holds a command back while a turn is running', () => {
    expect(waitsForTheTurn('/compact', true)).toBe(true)
    expect(waitsForTheTurn('  /clear', true)).toBe(true)
  })

  // An ordinary message the CLI does show the agent at its next step, so it goes now.
  it('lets an ordinary message into a running turn', () => {
    expect(waitsForTheTurn('carry on with the refactoring', true)).toBe(false)
    expect(waitsForTheTurn('the path is /tmp/x', true)).toBe(false)
  })

  it('holds nothing back when the agent is free', () => {
    expect(waitsForTheTurn('/compact', false)).toBe(false)
  })

  // Something the person wrote before the slash makes it no command. What the panel itself puts ahead - the
  // output of a "!" command, a quote - never gets here: the field alone is asked about (see submit in App).
  it('does not see a command behind text that came before it', () => {
    expect(waitsForTheTurn('$ git status\non main\n\n/compact', true)).toBe(false)
  })

  it('tells a command from a message', () => {
    expect(isCommand('/compact now')).toBe(true)
    expect(isCommand('compact /now')).toBe(false)
  })
})
