import { describe, expect, it } from 'vitest'
import type { AgentEvent, AgentModelUsage, AgentUsage } from '../protocol'
import { formatSpend, initialPanelState, reducePanel, type PanelAction, type PanelState } from './build'
import { spendSince, spendStart } from './turnSpend'
import type { MetaItem } from './types'

const OPUS = 'claude-opus-5-6'
const HAIKU = 'claude-haiku-5-5'
const FOREIGN = 'gpt-6.3-astra-fast'

/** A model's running total: fresh input, cache read, cache written, output, dollars. */
const total = (
  [inputTokens, cacheReadInputTokens, cacheCreationInputTokens, outputTokens, costUSD]: number[],
  costBasis: AgentModelUsage['costBasis'] = 'list',
): AgentModelUsage => ({
  inputTokens,
  cacheReadInputTokens,
  cacheCreationInputTokens,
  outputTokens,
  costUSD,
  ...(costBasis ? { costBasis } : {}),
})

const usage = (input: number, read: number, written: number, output: number): AgentUsage => ({
  input_tokens: input,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: written,
  output_tokens: output,
})

describe('where a turn began in the running totals', () => {
  const before = { [OPUS]: total([10, 1000, 500, 100, 1]) }

  it('carries on from the last total seen, the subagents making the growth bigger than the turn', () => {
    const now = { [OPUS]: total([12, 2000, 600, 150, 1.5]), [HAIKU]: total([5, 0, 3000, 40, 0.1]) }
    expect(spendStart(before, now, usage(2, 1000, 100, 50))).toBe(before)
  })

  it('is zero when the totals hold this turn and nothing else', () => {
    const now = { [OPUS]: total([2, 0, 100, 50, 0.2]) }
    expect(spendStart(undefined, now, usage(2, 0, 100, 50))).toEqual({})
    // The process was killed and the next one started its count over.
    expect(spendStart(before, now, usage(2, 0, 100, 50))).toEqual({})
  })

  it('is unknown for a conversation resumed with a past the panel never saw', () => {
    expect(spendStart(undefined, { [OPUS]: total([12, 2000, 600, 150, 1.5]) }, usage(2, 1000, 100, 50))).toBeUndefined()
  })

  // Measured on a killed process: the next one came back with an older total, and the difference from the last
  // one seen was a hundredth of what the turn cost.
  it('is unknown when the growth is smaller than the turn itself', () => {
    expect(spendStart(before, { [OPUS]: total([10, 1035, 500, 100, 1.01]) }, usage(2, 1000, 36, 3))).toBeUndefined()
  })

  it('does not let one model’s growth cover another’s step back, or a model gone', () => {
    const own = usage(2, 1000, 100, 50)
    expect(
      spendStart(before, { [OPUS]: total([10, 900, 500, 100, 1]), [HAIKU]: total([5, 9000, 900, 90, 1]) }, own),
    ).toBeUndefined()
    expect(spendStart(before, { [HAIKU]: total([50, 9000, 900, 900, 5]) }, own)).toBeUndefined()
    // The money alone stepping back says the same.
    expect(spendStart(before, { [OPUS]: total([12, 2000, 600, 150, 0.9]) }, own)).toBeUndefined()
  })
})

describe('what was spent between two totals', () => {
  it('counts the cache into the input and adds the models up', () => {
    const before = { [OPUS]: total([10, 1000, 500, 100, 1]) }
    const now = { [OPUS]: total([12, 2000, 600, 150, 1.5]), [HAIKU]: total([5, 0, 3000, 40, 0.25]) }
    expect(spendSince(before, now)).toEqual({ input: 4107, output: 90, costUsd: 0.75 })
  })

  it('names no price once a model without one took part', () => {
    const known = { [OPUS]: total([10, 1000, 500, 100, 1]) }
    const mixed = { ...known, [FOREIGN]: total([500, 0, 0, 20, 3], 'unknown') }
    expect(spendSince({}, mixed)).toEqual({ input: 2010, output: 120 })
    // A CLI too old to say which prices it went by.
    expect(spendSince({}, { [OPUS]: { ...total([10, 0, 0, 5, 1]), costBasis: undefined } })).toEqual({ input: 10, output: 5 })
    // It took part earlier, not in this turn: the price is whole again.
    expect(spendSince(mixed, { ...mixed, [OPUS]: total([20, 1000, 500, 110, 2]) })).toEqual({
      input: 10,
      output: 10,
      costUsd: 1,
    })
  })

  it('takes the organisation’s own prices for prices', () => {
    expect(spendSince({}, { [OPUS]: total([10, 0, 0, 5, 1], 'managed') })?.costUsd).toBe(1)
  })
})

describe('the reading itself', () => {
  it('is written the way the panel writes tokens and money', () => {
    expect(formatSpend({ input: 893_600, output: 4_000, costUsd: 0.331 })).toBe('893.6k in / 4.0k out / ~$0.33')
    expect(formatSpend({ input: 900, output: 12, costUsd: 0.0004 })).toBe('900 in / 12 out / <$0.01')
    expect(formatSpend({ input: 900, output: 12, costUsd: 0.03 - 0.02 })).toBe('900 in / 12 out / ~$0.01')
    expect(formatSpend({ input: 900, output: 12 })).toBe('900 in / 12 out')
  })
})

describe('the row under a turn', () => {
  const result = (own: AgentUsage, modelUsage?: Record<string, AgentModelUsage>): PanelAction => ({
    kind: 'agent',
    event: { type: 'result', subtype: 'success', duration_ms: 1000, usage: own, ...(modelUsage ? { modelUsage } : {}) },
  })
  const agent = (event: AgentEvent): PanelAction => ({ kind: 'agent', event })
  const prompt: PanelAction = { kind: 'prompt', tokens: [{ kind: 'text', value: 'go' }], quotes: [] }
  const run = (actions: PanelAction[], from: PanelState = initialPanelState): PanelState =>
    actions.reduce((state, action) => reducePanel(state, action, 1_700_000_000_000), from)
  const rows = (state: PanelState): MetaItem[] => state.items.filter((item): item is MetaItem => item.kind === 'meta')
  const spends = (state: PanelState) => rows(state).map((row) => row.spend)

  const own = usage(2, 0, 100, 50)
  const first = { [OPUS]: total([2, 0, 100, 50, 1]) }
  const second = { [OPUS]: total([4, 0, 200, 100, 3]) }
  const third = { [OPUS]: total([6, 0, 300, 150, 7]) }

  /** A background agent started and its turn closed over it - the work goes on. */
  const launch: PanelAction[] = [
    agent({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', id: 'toolu-1', name: 'Agent', input: { prompt: 'look', subagent_type: 'reviewer' } }] },
    }),
    agent({ type: 'system', subtype: 'task_started', task_id: 'task-1', tool_use_id: 'toolu-1', task_type: 'local_agent' }),
    agent({
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'toolu-1', content: 'Async agent launched successfully. Agent ID: task-1' }] },
    }),
  ]
  const reported: PanelAction[] = [
    { kind: 'status', status: 'idle' },
    agent({ type: 'system', subtype: 'task_notification', task_id: 'task-1', status: 'completed', summary: 'Done' }),
    { kind: 'status', status: 'running' },
  ]

  it('says each turn’s own figures', () => {
    const state = run([prompt, result(own, first), prompt, result(own, second)])
    expect(spends(state)).toEqual([
      { input: 102, output: 50, costUsd: 1 },
      { input: 102, output: 50, costUsd: 2 },
    ])
  })

  it('says the whole work’s figures on the row that closes it, like its time', () => {
    const state = run([prompt, result(own, first), prompt, ...launch, result(own, second), ...reported, result(own, third)])
    expect(spends(state).at(-1)).toEqual({ input: 204, output: 100, costUsd: 6 })
  })

  it('keeps silent about a whole work one turn of which was lost', () => {
    const jumped = { [OPUS]: total([900, 0, 9000, 5000, 70]) }
    const state = run([prompt, ...launch, result(own, jumped), ...reported, result(own, { [OPUS]: total([902, 0, 9100, 5050, 71]) })])
    // The first turn has its own main thread to speak for; the whole has nothing to be measured from.
    expect(spends(state)).toEqual([undefined, undefined])
  })

  it('says nothing on a row with subagents still at work, and all of it on the one that closes the work', () => {
    const state = run([prompt, ...launch, result(own, first), ...reported, result(own, second)])
    expect(spends(state)).toEqual([undefined, { input: 204, output: 100, costUsd: 3 }])
  })

  it('names what a stopped turn spent, subagents left at work or not', () => {
    const state = run([prompt, ...launch, { kind: 'stopRequested' }, result(own, first)])
    expect(spends(state)).toEqual([{ input: 102, output: 50, costUsd: 1 }])
  })

  // Between the first result and the next message they went on spending, and nobody named how much.
  it('does not charge a new request for the subagents of the one before it', () => {
    const [idle, done] = reported
    const state = run([prompt, ...launch, result(own, first), idle!, prompt, done!, result(own, second), prompt, result(own, third)])
    expect(spends(state)).toEqual([undefined, { input: 102, output: 50 }, { input: 102, output: 50, costUsd: 4 }])
  })

  it('does not charge a new request for subagents that finished with no turn to close their work', () => {
    const [idle, done] = reported
    const state = run([prompt, ...launch, result(own, first), idle!, done!, prompt, result(own, third)])
    expect(spends(state).at(-1)).toEqual({ input: 102, output: 50 })
  })

  it('does not charge a stopped turn for the subagents that worked before it', () => {
    const [idle, , running] = reported
    const stopped = (said: AgentUsage) =>
      run([prompt, ...launch, result(own, first), idle!, running!, { kind: 'stopRequested' }, result(said, third)])
    expect(rows(stopped(own)).at(-1)?.outcome?.state).toBe('stopped')
    expect(spends(stopped(own)).at(-1)).toEqual({ input: 102, output: 50 })
    expect(spends(stopped(usage(0, 0, 0, 0))).at(-1)).toBeUndefined()
  })

  it('gives tokens without a price for the first turn of a resumed conversation, and both after it', () => {
    const state = run([prompt, result(own, { [OPUS]: total([902, 0, 9100, 5050, 71]) }), prompt, result(own, { [OPUS]: total([904, 0, 9200, 5100, 72]) })])
    expect(spends(state)).toEqual([
      { input: 102, output: 50 },
      { input: 102, output: 50, costUsd: 1 },
    ])
  })

  it('stands on a stopped turn too, and stays out of the marker the IDE reads', () => {
    const [row] = rows(run([prompt, { kind: 'stopRequested' }, result(own, first)]))
    expect(row?.outcome?.state).toBe('stopped')
    expect(row?.spend).toEqual({ input: 102, output: 50, costUsd: 1 })
    expect(row?.stats).toEqual([expect.stringMatching(/^Stopped by you( · \S+)?$/)])
  })

  it('does not charge the next turn for one that ended without a result', () => {
    const state = run([prompt, result(own, first), prompt, { kind: 'stopRequested' }, { kind: 'status', status: 'idle' }, prompt, result(own, third)])
    expect(spends(state)).toEqual([{ input: 102, output: 50, costUsd: 1 }, undefined, { input: 102, output: 50 }])
  })

  it('starts from zero again after /clear', () => {
    const state = run([prompt, result(own, second), agent({ type: 'conversation_reset' }), prompt, result(own, { ...first, [HAIKU]: total([5, 0, 0, 5, 1]) })])
    expect(spends(state)).toEqual([{ input: 107, output: 55, costUsd: 2 }])
  })

  // The CLI's own shapes (2.1.357): `/clear` closes with an empty total, `/model` with the whole one and no usage.
  it('is not thrown off by a turn that never went to the model', () => {
    const nothing = usage(0, 0, 0, 0)
    const cleared = run([prompt, result(own, second), prompt, agent({ type: 'conversation_reset' }), result(nothing, {}), prompt, result(own, first)])
    expect(spends(cleared)).toEqual([undefined, { input: 102, output: 50, costUsd: 1 }])

    const switched = run([prompt, result(own, first), prompt, result(nothing, first), prompt, result(own, second)])
    expect(spends(switched)).toEqual([{ input: 102, output: 50, costUsd: 1 }, undefined, { input: 102, output: 50, costUsd: 2 }])
  })

  it('counts an interrupted turn, whose usage the CLI leaves at zero', () => {
    const state = run([prompt, result(own, first), prompt, { kind: 'stopRequested' }, result(usage(0, 0, 0, 0), second)])
    expect(spends(state).at(-1)).toEqual({ input: 102, output: 50, costUsd: 2 })
  })

  describe('with a process of its own for every start', () => {
    const fresh: PanelAction = { kind: 'processStarted', continued: false }
    const resumed: PanelAction = { kind: 'processStarted', continued: true }
    const withHelpers = { ...first, [HAIKU]: total([5, 0, 900, 95, 2]) }

    // The message that raises the process is said before the process is up.
    it('prices the first turn of a new conversation, its subagents included', () => {
      expect(spends(run([prompt, fresh, result(own, withHelpers)]))).toEqual([{ input: 1007, output: 145, costUsd: 3 }])
      expect(spends(run([fresh, prompt, result(own, withHelpers)]))).toEqual([{ input: 1007, output: 145, costUsd: 3 }])
    })

    it('prices the whole work begun with a new conversation', () => {
      const state = run([prompt, fresh, ...launch, result(own, first), ...reported, result(own, third)])
      expect(spends(state).at(-1)).toEqual({ input: 306, output: 150, costUsd: 7 })
    })

    // A sleep, a terminal, a kill: what was spent in between belongs to nobody here.
    it('does not charge a turn for what another process spent', () => {
      const state = run([prompt, result(own, first), prompt, resumed, result(own, second), prompt, result(own, third)])
      expect(spends(state)).toEqual([
        { input: 102, output: 50, costUsd: 1 },
        { input: 102, output: 50 },
        { input: 102, output: 50, costUsd: 4 },
      ])
    })

    it('keeps silent about the whole when its process changed half-way', () => {
      const state = run([prompt, fresh, ...launch, result(own, first), ...reported, resumed, result(own, third)])
      expect(spends(state).at(-1)).toBeUndefined()
    })
  })

  // The guess is paid for after the result and never named: with one in between, the growth is not the turn's.
  describe('with a process that guesses the next message', () => {
    const fresh: PanelAction = { kind: 'processStarted', continued: false }
    const resumed: PanelAction = { kind: 'processStarted', continued: true }
    const guessed = (...of: Parameters<typeof result>): PanelAction => ({ ...result(...of), suggestions: true }) as PanelAction
    const guess = agent({ type: 'prompt_suggestion', suggestion: 'run the tests' })

    // A guess cut off by the next message is paid for too, and leaves no line of its own.
    it('prices the first turn alone, and gives the next ones the tokens of their own', () => {
      const all = [{ input: 102, output: 50, costUsd: 1 }, { input: 102, output: 50 }]
      expect(spends(run([prompt, fresh, guessed(own, first), guess, prompt, guessed(own, third)]))).toEqual(all)
      expect(spends(run([prompt, fresh, guessed(own, first), prompt, guessed(own, third)]))).toEqual(all)
    })

    it('says nothing about a work it guessed in the middle of', () => {
      const state = run([prompt, fresh, ...launch, guessed(own, first), ...reported, guessed(own, third)])
      expect(spends(state)).toEqual([undefined, undefined])
    })

    it('does so after /clear, for a client that joined later and saw nothing before it', () => {
      const nothing = usage(0, 0, 0, 0)
      const state = run([agent({ type: 'conversation_reset' }), guessed(nothing, {}), prompt, guessed(own, first), prompt, guessed(own, third)])
      expect(spends(state).at(-1)).toEqual({ input: 102, output: 50 })
    })

    it('counts again once a process without guesses takes over', () => {
      const state = run([prompt, fresh, guessed(own, first), prompt, resumed, result(own, second), prompt, result(own, third)])
      expect(spends(state).at(-1)).toEqual({ input: 102, output: 50, costUsd: 4 })
    })

    it('trusts a guess that came over the word of its process', () => {
      expect(spends(run([prompt, result(own, first), guess, prompt, result(own, third)])).at(-1)).toEqual({ input: 102, output: 50 })
      expect(spends(run([prompt, result(own, first), prompt, guess, result(own, third)])).at(-1)).toEqual({ input: 102, output: 50 })
    })
  })

  it('does not charge the next turn for a side question asked before it', () => {
    const state = run([prompt, result(own, first), { kind: 'spentAside' }, prompt, result(own, third), prompt, result(own, { [OPUS]: total([8, 0, 400, 200, 8]) })])
    expect(spends(state).slice(1)).toEqual([
      { input: 102, output: 50 },
      { input: 102, output: 50, costUsd: 1 },
    ])
  })

  it('does not charge a turn for a side question that ended during it, and counts on from there', () => {
    const state = run([prompt, result(own, first), prompt, { kind: 'spentAside' }, result(own, second), prompt, result(own, third)])
    expect(spends(state).slice(1)).toEqual([{ input: 102, output: 50 }, { input: 102, output: 50, costUsd: 4 }])
  })

  // The IDE says so before the result, and again when the answer comes: the question may be counted on either side of it.
  it('charges nobody for a side question still unanswered when the turn ends', () => {
    const aside: PanelAction = { kind: 'spentAside' }
    const state = run([prompt, result(own, first), prompt, aside, result(own, second), aside, prompt, result(own, third)])
    expect(spends(state).slice(1)).toEqual([{ input: 102, output: 50 }, { input: 102, output: 50 }])
  })

  it('keeps silent about a work with a side question in the middle of it', () => {
    const state = run([prompt, ...launch, result(own, first), ...reported, { kind: 'spentAside' }, result(own, third)])
    expect(spends(state).at(-1)).toBeUndefined()
  })

  // The Stop is known only to the window it was pressed in: a phone and a reloaded panel see the turn just end.
  it('does not charge the next turn for one that ended without a result, whoever stopped it', () => {
    const state = run([prompt, result(own, first), prompt, { kind: 'status', status: 'idle' }, prompt, result(own, third)])
    expect(spends(state)).toEqual([{ input: 102, output: 50, costUsd: 1 }, { input: 102, output: 50 }])
  })

  it('goes on counting through the idle that follows every result', () => {
    const idle: PanelAction = { kind: 'status', status: 'idle' }
    const state = run([prompt, result(own, first), idle, prompt, result(own, second), idle])
    expect(spends(state).at(-1)).toEqual({ input: 102, output: 50, costUsd: 2 })
  })

  it('does not charge the next turn for the ones a rewind cut off', () => {
    const cut: PanelAction[] = [prompt, { kind: 'rewound', uuid: 'u-1', all: false }, { kind: 'status', status: 'idle' }]
    const state = run([prompt, result(own, first), ...cut, prompt, result(own, third)])
    expect(spends(state).at(-1)).toEqual({ input: 102, output: 50 })
  })

  it('does not charge the next turn for the ones the journal no longer holds', () => {
    const gap: PanelAction = { kind: 'checkpoint', chip: 'EARLIER', target: '', targetKey: 'notKept' }
    expect(spends(run([prompt, result(own, first), gap, prompt, result(own, third)])).at(-1)).toEqual({ input: 102, output: 50 })
  })

  it('counts a turn that came up without a prompt from the last total seen', () => {
    const state = run([prompt, result(own, first), { kind: 'status', status: 'idle' }, { kind: 'status', status: 'running' }, result(own, second)])
    expect(spends(state).at(-1)).toEqual({ input: 102, output: 50, costUsd: 2 })
  })

  it('does not start the count over for a message written into a running turn', () => {
    const steering: PanelAction = { kind: 'prompt', tokens: [{ kind: 'text', value: 'and this' }], quotes: [], steering: true }
    const state = run([prompt, result(own, first), prompt, ...launch, result(own, second), ...reported, steering, result(own, third)])
    expect(spends(state).at(-1)).toEqual({ input: 204, output: 100, costUsd: 6 })
  })

  it('keeps silent about the whole when a turn of it was stopped without a result', () => {
    const [idle, done, running] = reported
    const state = run([
      prompt,
      result(own, first),
      prompt,
      ...launch,
      { kind: 'stopRequested' },
      idle!,
      running!,
      done!,
      result(own, second),
    ])
    expect(spends(state).at(-1)).toBeUndefined()
  })

  it('moves the count on under a turn that draws no row', () => {
    const quiet = { ...run([prompt, result(own, first), prompt]), suppressNextMeta: true }
    const state = run([result(own, second), prompt, result(own, third)], quiet)
    expect(spends(state)).toEqual([
      { input: 102, output: 50, costUsd: 1 },
      { input: 102, output: 50, costUsd: 4 },
    ])
  })

  it('takes nothing from a replay', () => {
    const state = run([{ kind: 'agent', event: { type: 'result', subtype: 'success', usage: own, modelUsage: first }, replay: true }])
    expect(spends(state)).toEqual([undefined])
    expect(state.spendTotals).toBeUndefined()
  })

  it('shows what it can on a CLI that sends no totals', () => {
    expect(spends(run([prompt, result(own)]))).toEqual([{ input: 102, output: 50 }])
    expect(spends(run([prompt, ...launch, result(own), ...reported, result(own)])).at(-1)).toBeUndefined()
  })
})
