import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../protocol'
import { agentWasHeard, reducePanel } from './build'
import { initialPanelState, type PanelState } from './panelState'
import { buildAgentTabs } from './streamStatus'
import { settledLog } from './tasks'
import type { TaskItem } from './types'

/**
 * What a subagent said, in the card it leaves in the feed - the shapes are recorded from CLI 2.1.358, live and
 * off its transcripts.
 */

const NOW = 1_700_000_000_000

const play = (events: AgentEvent[], replay = false): PanelState =>
  events.reduce((state, event) => reducePanel(state, { kind: 'agent', event, replay }, NOW), initialPanelState)

const taskOf = (state: PanelState): TaskItem =>
  state.items.find((item): item is TaskItem => item.kind === 'task')!

const textsOf = (state: PanelState): string[] => taskOf(state).log.map((line) => line.text)

const launch: AgentEvent = {
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id: 'call-1', name: 'Agent', input: { prompt: 'Review it' } }] },
}

const started: AgentEvent = { type: 'system', subtype: 'task_started', task_id: 'a1', tool_use_id: 'call-1' }

const launched: AgentEvent = {
  type: 'user',
  message: {
    content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'Async agent launched successfully.\nagentId: a1' }],
  },
  toolUseResult: { agentId: 'a1' },
}

const says = (block: unknown): AgentEvent =>
  ({ type: 'assistant', message: { content: [block] }, parent_tool_use_id: 'call-1' }) as AgentEvent

const text = (words: string) => says({ type: 'text', text: words })
const bash = says({ type: 'tool_use', id: 'sub-1', name: 'Bash', input: { command: 'git status' } })
const handback = says({ type: 'tool_use', id: 'sub-2', name: 'SubagentHandback', input: { message: '# Report\n\nTwo bugs.' } })

const ended = (summary: string, status = 'completed'): AgentEvent => ({
  type: 'system',
  subtype: 'task_notification',
  task_id: 'a1',
  status,
  summary,
})

const POINTER = 'This agent\'s report was delivered to you as a message from "a1". It is not repeated here.'

describe('a subagent report while it is live', () => {
  it('is what it handed back, not the call it handed it back with', () => {
    const state = play([launch, started, launched, bash, handback, ended(POINTER)])

    expect(textsOf(state)).toEqual(['Bash: git status', '# Report\n\nTwo bugs.'])
    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'ok' })
  })

  it('is not said twice when the end is announced with the same words', () => {
    const state = play([launch, started, launched, bash, text('All good.'), ended('All good.')])

    expect(textsOf(state)).toEqual(['Bash: git status', 'All good.'])
  })

  it('is not said twice when the call itself returns with it', () => {
    const result: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'Service words\n  All good.' }] },
      tool_use_result: { agentId: 'a1', content: [{ type: 'text', text: 'All good.' }] },
    }

    expect(textsOf(play([launch, started, text('All good.'), ended('All good.'), result]))).toEqual(['All good.'])
  })

  // A CLI that forwards none of the agent's words: the end is the only place they are said.
  it('comes from the end when the agent itself was not heard', () => {
    expect(textsOf(play([launch, started, launched, bash, ended('All good.')]))).toEqual(['Bash: git status', 'All good.'])
  })

  it('is not said twice, and its time is not lost, when such a CLI announces the end and then returns it', () => {
    const result: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'All good.' }] },
    }
    const state = [launch, started, bash, ended('All good.'), result].reduce(
      (current, event, second) => reducePanel(current, { kind: 'agent', event }, NOW + second * 1000),
      initialPanelState,
    )

    expect(textsOf(state)).toEqual(['Bash: git status', 'All good.'])
    expect(taskOf(state).duration).toBe('3.0s')
  })

  it('is still shown when the end was announced without it', () => {
    const result: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'All good.' }] },
    }

    expect(textsOf(play([launch, started, ended('Agent "x" finished'), result]))).toEqual(['Agent "x" finished', 'All good.'])
  })

  // What was said before a call is a remark on the way, and the end still has the answer to give.
  it('does not mistake a remark before a call for the report', () => {
    const state = play([launch, started, launched, text('Looking.'), bash, ended('All good.')])

    expect(textsOf(state)).toEqual(['Looking.', 'Bash: git status', 'All good.'])
  })

  it('still says why an agent failed after it had spoken', () => {
    const state = play([launch, started, launched, text('Looking.'), ended('API error', 'failed')])

    expect(taskOf(state).outcome).toBe('failed')
    expect(textsOf(state)).toEqual(['Looking.', '', 'API error'])
  })
})

describe('what a subagent says on the way', () => {
  it('keeps every paragraph, as one entry of the log', () => {
    expect(textsOf(play([launch, started, text('First.\n\nSecond.')]))).toEqual(['First.\n\nSecond.'])
  })

  it('bounds a very long one and says how much was left out', () => {
    const log = taskOf(play([launch, started, text(Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n'))])).log

    expect(log).toHaveLength(2)
    expect(log[0]?.text.split('\n')).toHaveLength(60)
    expect(log[1]?.note).toEqual({ kind: 'moreLines', count: 40 })
  })

  it('keeps a thought that has words in it and drops an empty one', () => {
    const state = play([
      launch,
      started,
      says({ type: 'thinking', thinking: '' }),
      says({ type: 'thinking', thinking: 'The tests first.' }),
    ])

    expect(taskOf(state).log).toEqual([{ text: 'The tests first.', tone: 'dim' }])
  })
})

/** Recorded: the steps keep the launching call, while the start and the end name the SendMessage one. */
describe('a finished subagent given more to do', () => {
  const send: AgentEvent = {
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id: 'call-2', name: 'SendMessage', input: { to: 'a1', message: 'And two' } }] },
  }
  const restarted: AgentEvent = { type: 'system', subtype: 'task_started', task_id: 'a1', tool_use_id: 'call-2' }
  const sent: AgentEvent = {
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: 'call-2', content: '{"success":true}' }] },
  }
  const first = [launch, started, launched, text('One.'), ended('One.')]
  const tasksOf = (state: PanelState) => state.items.filter((item) => item.kind === 'task')

  it('goes on in the card it has, which is at work again', () => {
    const state = play([...first, send, restarted, sent])

    expect(tasksOf(state)).toHaveLength(1)
    expect(taskOf(state)).toMatchObject({ pending: true, outcome: undefined })
    expect(textsOf(state)).toEqual(['One.', 'And two'])
    // Hidden when it finished, it is in the header again while it works.
    expect(buildAgentTabs(state, [], new Set(['call-1']))).toHaveLength(1)
  })

  it('adds its second report to the first', () => {
    const state = play([...first, send, restarted, sent, bash, text('Two.'), ended('Two.')])

    expect(tasksOf(state)).toHaveLength(1)
    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'ok' })
    expect(textsOf(state)).toEqual(['One.', 'And two', 'Bash: git status', 'Two.'])
    expect(buildAgentTabs(state, [], new Set(['call-1']))).toHaveLength(0)
  })

  // The end of a turn closes what the turn stood for, and a resumed agent works apart from it.
  it('outlives a stopped turn even when the one it was launched in waited for it', () => {
    const returned: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'One.' }] },
    }
    const turnEnded: AgentEvent = { type: 'result', subtype: 'success', duration_ms: 1, num_turns: 1 }

    const working = play([launch, started, text('One.'), returned, send, restarted, sent])
    const stopped = reducePanel(working, { kind: 'stopRequested' }, NOW)

    expect(taskOf(reducePanel(stopped, { kind: 'agent', event: turnEnded }, NOW)).pending).toBe(true)
  })

  it('does not start over when it is told something while still at work', () => {
    const working = play([launch, started, launched, text('One.')])
    const later = reducePanel(working, { kind: 'agent', event: restarted }, NOW + 60_000)

    expect(later.items).toEqual(working.items)
    expect(later.startedAt).toEqual(working.startedAt)
  })

  it('is recognised in a conversation opened from the history', () => {
    const past = play([launch, launched], true)
    const state = [restarted, text('Two.'), ended('Two.')].reduce(
      (current, event) => reducePanel(current, { kind: 'agent', event }, NOW),
      reducePanel(past, { kind: 'replayFinished' }, NOW),
    )

    expect(tasksOf(state)).toHaveLength(1)
    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'ok' })
    expect(textsOf(state).at(-1)).toBe('Two.')
  })
})

/** What a chip's screen shows, row by row: a word for the kind, and what it says. */
const rowsOf = (state: PanelState, card = 'call-1'): string[] =>
  (state.agentFeeds[card]?.items ?? []).map((item) => {
    if (item.kind === 'user') return `asked: ${item.tokens.map((token) => ('value' in token ? token.value : '')).join('')}`
    if (item.kind === 'text') return `said: ${item.source}`
    if (item.kind === 'think') return `thought: ${item.thoughts.join(' | ')}`
    if (item.kind === 'toolGroup') return `calls: ${item.tools.map((tool) => `${tool.toolName}${tool.pending ? '…' : ''}`).join(', ')}`
    return item.kind
  })

const returns = (id: string, content: string): AgentEvent => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
  parent_tool_use_id: 'call-1',
})

describe("a working subagent's own feed", () => {
  it('is its conversation: the errand, the thoughts together, the calls with what they returned, the report', () => {
    const state = play([
      launch,
      started,
      launched,
      says({ type: 'thinking', thinking: 'The tests first.' }),
      bash,
      returns('sub-1', 'On branch main'),
      says({ type: 'thinking', thinking: 'Clean.' }),
      handback,
      ended(POINTER),
    ])

    expect(rowsOf(state)).toEqual([
      'asked: Review it',
      'thought: The tests first. | Clean.',
      'calls: Bash',
      'said: # Report\n\nTwo bugs.',
    ])
    const calls = state.agentFeeds['call-1']!.items.find((item) => item.kind === 'toolGroup')
    expect(calls).toMatchObject({ tools: [{ detail: [{ text: 'On branch main' }] }] })
    // And none of it is in the conversation that launched it.
    expect(state.items).toHaveLength(1)
  })

  it('opens with the errand of an agent that no call of the stream launched', () => {
    const raised: AgentEvent = { type: 'system', subtype: 'task_started', task_id: 'a7', tool_use_id: 'inner', prompt: 'Angle A' }
    const step = { ...text('Reading.'), parent_tool_use_id: 'inner' } as AgentEvent

    expect(rowsOf(play([raised, step]), 'a7')).toEqual(['asked: Angle A', 'said: Reading.'])
  })

  it('says the answer of an agent whose words the CLI kept to itself', () => {
    expect(rowsOf(play([launch, started, launched, bash, returns('sub-1', 'ok'), ended('All good.')]))).toEqual([
      'asked: Review it',
      'calls: Bash',
      'said: All good.',
    ])

    const result: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'All good.' }] },
    }
    for (const events of [[result], [ended('All good.'), result]]) {
      expect(rowsOf(play([launch, started, bash, returns('sub-1', 'ok'), ...events])).slice(2)).toEqual(['said: All good.'])
    }
  })

  it('leaves no call running once the agent is not', () => {
    const state = play([launch, started, launched, bash, ended('Killed', 'stopped')])

    expect(rowsOf(state).at(-1)).toBe('calls: Bash')
    expect(state.agentFeeds['call-1']?.startedAt).toEqual({})
  })

  it('counts the files it edits on the turn and on the card, once each', () => {
    const edit = says({
      type: 'tool_use',
      id: 'sub-3',
      name: 'Edit',
      input: { file_path: '/p/a.ts', old_string: 'a', new_string: 'b' },
    })
    const edited = {
      ...returns('sub-3', 'updated'),
      tool_use_result: {
        filePath: '/p/a.ts',
        structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] }],
      },
    } as AgentEvent
    const state = play([launch, started, launched, edit, edited])

    expect(state.turnChanges).toHaveLength(1)
    expect(state.agentFeeds['call-1']?.items.at(-1)).toMatchObject({ tools: [{ meta: { kind: 'diff', added: 1, removed: 1 } }] })
    expect(state.agentFeeds['call-1']?.turnChanges).toEqual([])
  })

  it('leaves the steps of an agent that was never heard to the log of its card', () => {
    const progress: AgentEvent = { type: 'system', subtype: 'task_progress', task_id: 'a1', last_tool_name: 'Grep' }
    const state = play([launch, started, launched, progress, ended('All good.')])

    expect(textsOf(state)).toEqual(['→ Grep', 'All good.'])
    expect(agentWasHeard(state.agentFeeds['call-1']!)).toBe(false)
  })

  it('ends the card of an agent this one launched together with the card of its own', () => {
    const inner = says({ type: 'tool_use', id: 'inner', name: 'Agent', input: { prompt: 'Deeper' } })
    const innerStarted: AgentEvent = { type: 'system', subtype: 'task_started', task_id: 'a2', tool_use_id: 'inner' }
    const innerSaid = { ...text('Deep answer.'), parent_tool_use_id: 'inner' } as AgentEvent
    const innerEnded: AgentEvent = { type: 'system', subtype: 'task_notification', task_id: 'a2', status: 'completed', summary: POINTER }
    const working = [launch, started, launched, inner, innerStarted, returns('inner', 'Async agent launched successfully.'), innerSaid]

    // Whichever of the two ends first.
    for (const ends of [[innerEnded], [ended('Done.'), innerEnded]]) {
      const state = play([...working, ...ends])

      expect(state.agentFeeds['call-1']?.items.find((item) => item.kind === 'task')).toMatchObject({
        id: 'inner',
        pending: false,
        outcome: 'ok',
        log: [{ text: 'Deep answer.' }],
      })
      expect(state.agentFeeds['call-1']?.startedAt).toEqual({})
    }
  })

  it('is the same object after a tick that moved no clock in it', () => {
    const state = play([launch, started, launched, text('All good.'), ended('All good.')])
    const busy = { ...state, startedAt: { other: NOW } }

    expect(reducePanel(busy, { kind: 'tick' }, NOW + 1000).agentFeeds).toBe(busy.agentFeeds)
  })

  // A reading agent is one group of calls, so a limit on rows alone would never be met.
  it('is bounded by its calls as well as by its rows, and says so', () => {
    const reads = Array.from({ length: 450 }, (_, index) => [
      says({ type: 'tool_use', id: `read-${index}`, name: 'Read', input: { file_path: `/p/${index}.ts` } }),
      returns(`read-${index}`, 'x'),
    ]).flat()
    const items = play([launch, started, launched, ...reads]).agentFeeds['call-1']!.items
    const calls = items.flatMap((item) => (item.kind === 'toolGroup' ? item.tools : []))

    expect(items[0]).toMatchObject({ kind: 'checkpoint', targetKey: 'notKept' })
    expect(calls.length).toBeGreaterThanOrEqual(300)
    expect(calls.length).toBeLessThanOrEqual(400)
    expect(calls.at(-1)?.id).toBe('read-449')
  })

  it('goes with its card, and is not kept for a past conversation', () => {
    const working = play([launch, started, launched, text('Looking.')])
    const cleared = reducePanel(working, { kind: 'agent', event: { type: 'conversation_reset' } as AgentEvent }, NOW)

    expect(cleared.agentFeeds).toEqual({})
    expect(play([launch, launched], true).agentFeeds).toEqual({})
  })

  it('is let go of by the next message once newer agents have finished', () => {
    const agents = Array.from({ length: 10 }, (_, index): AgentEvent[] => [
      { type: 'system', subtype: 'task_started', task_id: `b${index}`, prompt: 'Go' },
      { type: 'system', subtype: 'task_notification', task_id: `b${index}`, status: 'completed', summary: 'Done.' },
    ]).flat()
    const state = play([...agents, launch, started, launched])
    const next = reducePanel(state, { kind: 'prompt', tokens: [], quotes: [] }, NOW)

    expect(Object.keys(state.agentFeeds)).toHaveLength(11)
    expect(Object.keys(next.agentFeeds)).toEqual(['b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9', 'call-1'])

    // Kept by when they last moved rather than by when they were launched.
    const again = { ...text('Once more.'), parent_tool_use_id: 'b0' } as AgentEvent
    const moved = reducePanel(reducePanel(state, { kind: 'agent', event: again }, NOW), { kind: 'prompt', tokens: [], quotes: [] }, NOW)
    expect(Object.keys(moved.agentFeeds)).toContain('b0')
    expect(Object.keys(moved.agentFeeds)).not.toContain('b2')
  })
})

/** Recorded: a message to an agent still at work starts nothing, so the call's result is all that tells of it. */
describe('a message to a subagent already launched', () => {
  const send: AgentEvent = {
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id: 'call-2', name: 'SendMessage', input: { to: 'a1', message: 'And **two**' } }] },
  }
  const reached = (result: object, isError = false): AgentEvent => ({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: 'call-2', content: JSON.stringify(result), is_error: isError }] },
  })
  const queued = reached({ success: true, message: 'Message queued for delivery', pin: { id: 'a1' } })
  const resumed = reached({ success: true, message: 'Resuming agent a1', resumedAgentId: 'a1' })
  const restarted: AgentEvent = { type: 'system', subtype: 'task_started', task_id: 'a1', tool_use_id: 'call-2', prompt: 'And **two**' }
  const voices = (state: PanelState) => settledLog(taskOf(state)).map((line) => [line.voice, line.text])

  it('is in the feed of one still at work, in its place', () => {
    const state = play([launch, started, launched, text('One.'), send, queued, text('Two.'), ended('Two.')])

    expect(rowsOf(state)).toEqual(['asked: Review it', 'said: One.', 'asked: And **two**', 'said: Two.'])
    // What it had said by then was a remark on the way, and only the last word is the answer.
    expect(voices(state)).toEqual([['said', 'One.'], ['asked', 'And **two**'], ['answer', 'Two.']])
  })

  it('is in the feed of one that had finished, once, between its two answers', () => {
    const state = play([launch, started, launched, text('One.'), ended('One.'), send, restarted, resumed, text('Two.'), ended('Two.')])

    expect(rowsOf(state)).toEqual(['asked: Review it', 'said: One.', 'asked: And **two**', 'said: Two.'])
    expect(voices(state)).toEqual([['answer', 'One.'], ['asked', 'And **two**'], ['answer', 'Two.']])
  })

  it('opens a feed that says its beginning is gone when the agent was launched in a past conversation', () => {
    const past = reducePanel(play([launch, launched], true), { kind: 'replayFinished' }, NOW)
    const state = [send, restarted, resumed, text('Two.')].reduce(
      (current, event) => reducePanel(current, { kind: 'agent', event }, NOW),
      past,
    )

    expect(rowsOf(state)).toEqual(['checkpoint', 'asked: And **two**', 'said: Two.'])
  })

  it('is not there when it was not delivered', () => {
    for (const refused of [reached({ success: false }, true), reached({ success: false })]) {
      expect(rowsOf(play([launch, started, launched, send, refused]))).toEqual(['asked: Review it'])
    }
  })

  it('is still answered when the CLI says the answer at the end alone', () => {
    const state = play([launch, started, launched, text('One.'), send, queued, ended('Two.')])

    expect(voices(state)).toEqual([['said', 'One.'], ['asked', 'And **two**'], ['answer', 'Two.']])
    expect(rowsOf(state).at(-1)).toBe('said: Two.')
  })

  it('does not repeat the last words it crossed with', () => {
    const state = play([launch, started, launched, text('One.'), send, queued, ended('One.')])

    expect(textsOf(state)).toEqual(['One.', 'And **two**'])
    expect(rowsOf(state)).toEqual(['asked: Review it', 'said: One.', 'asked: And **two**'])
  })

  it('keeps the same answer given twice', () => {
    const state = play([launch, started, launched, text('One.'), ended('One.'), send, restarted, resumed, ended('One.')])

    expect(voices(state)).toEqual([['answer', 'One.'], ['asked', 'And **two**'], ['answer', 'One.']])
    expect(rowsOf(state).at(-1)).toBe('said: One.')
  })

  it('takes an answer that repeats the message for an answer', () => {
    const state = play([launch, started, launched, text('One.'), ended('One.'), send, restarted, resumed, ended('And **two**')])

    expect(voices(state).at(-1)).toEqual(['answer', 'And **two**'])
  })

  // The card stands above what is loaded: the message's own result used to be taken for the agent's answer.
  it('gives an agent whose card is not loaded one that works, and holds the message once', () => {
    const state = play([send, restarted, resumed])

    expect(taskOf(state)).toMatchObject({ taskId: 'a1', pending: true, background: true })
    expect(textsOf(state)).toEqual(['And **two**'])
    expect(rowsOf(state, 'a1')).toEqual(['checkpoint', 'asked: And **two**'])
  })

  it('goes with everything after it when the conversation is rewound past it', () => {
    const before = play([launch, started, launched, text('One.'), ended('One.')])
    const asked = reducePanel(before, { kind: 'prompt', tokens: [], quotes: [], uuid: 'u-2' }, NOW)
    const after = [send, restarted, resumed, bash, text('Two.'), ended('Two.')].reduce(
      (current, event) => reducePanel(current, { kind: 'agent', event }, NOW),
      asked,
    )
    const state = reducePanel(after, { kind: 'rewound', uuid: 'u-2' }, NOW)

    expect(textsOf(after)).toContain('Two.')
    expect(voices(state)).toEqual([['answer', 'One.']])
    expect(rowsOf(state)).toEqual(['asked: Review it', 'said: One.'])
  })

  it('claims no answer for an agent that was still at work when the rewound message reached it', () => {
    const working = play([launch, started, launched, text('Looking.'), bash])
    const asked = reducePanel(working, { kind: 'prompt', tokens: [], quotes: [], uuid: 'u-2' }, NOW)
    const finished = [send, queued, text('Two.'), ended('Two.')].reduce(
      (current, event) => reducePanel(current, { kind: 'agent', event }, NOW),
      asked,
    )
    const state = reducePanel(finished, { kind: 'rewound', uuid: 'u-2' }, NOW)

    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'stopped' })
    expect(textsOf(state)).toEqual(['Looking.', 'Bash: git status', ''])
    expect(voices(state).some(([voice]) => voice === 'answer')).toBe(false)
  })

  it('leaves the card as it had ended before, however the rewound work went and however long it ran', () => {
    const at = (state: PanelState, second: number, ...events: AgentEvent[]) =>
      events.reduce((current, event) => reducePanel(current, { kind: 'agent', event }, NOW + second * 1000), state)
    const steps = Array.from({ length: 450 }, (_, index) =>
      says({ type: 'tool_use', id: `step-${index}`, name: 'Read', input: { file_path: `/p/${index}.ts` } }),
    )

    const first = at(at(initialPanelState, 0, launch, started, launched, text('One.')), 10, ended('One.'))
    const asked = reducePanel(first, { kind: 'prompt', tokens: [], quotes: [], uuid: 'u-2' }, NOW)
    const failed = at(at(asked, 20, send, restarted, resumed, ...steps), 50, ended('API error', 'failed'))
    const state = reducePanel(failed, { kind: 'rewound', uuid: 'u-2' }, NOW)

    expect(taskOf(failed)).toMatchObject({ outcome: 'failed', duration: '30s' })
    expect(taskOf(state)).toMatchObject({ outcome: 'ok', duration: '10s' })
    expect(voices(state)).toEqual([['answer', 'One.']])
    // Trimmed since, the feed cannot be cut where the message stood, and is not shown at all.
    expect(state.agentFeeds).toEqual({})
  })

  it('finds an agent launched side by side with another in a past conversation', () => {
    const both: AgentEvent = {
      type: 'user',
      message: {
        content: ['call-1', 'call-9'].map((id) => ({
          type: 'tool_result',
          tool_use_id: id,
          content: 'Async agent launched successfully.',
        })),
      },
    }
    const notified: AgentEvent = {
      type: 'user',
      message: {
        content: '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>call-1</tool-use-id>\n<status>completed</status>\n<result>One.</result>\n</task-notification>',
      },
      origin: { kind: 'task-notification' },
    }

    expect(textsOf(play([launch, both, notified, send, resumed], true))).toEqual(['One.', 'And **two**'])
  })

  it('stands on the card of a past conversation too, with the answer to it', () => {
    const notified = (call: string, result: string): AgentEvent => ({
      type: 'user',
      message: {
        content: [{
          type: 'text',
          text: `<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>${call}</tool-use-id>\n<status>completed</status>\n<result>${result}</result>\n</task-notification>`,
        }],
      },
      origin: { kind: 'task-notification' },
    })
    const state = play([launch, launched, notified('call-1', 'One.'), send, resumed, notified('call-2', 'Two.')], true)

    expect(voices(state)).toEqual([['answer', 'One.'], ['asked', 'And **two**'], ['answer', 'Two.']])
  })

  it("is read from the agent's own transcript without the words the CLI wraps it in", () => {
    const record = (content: string): AgentEvent => ({
      type: 'user',
      isMeta: true,
      origin: { kind: 'coordinator' },
      message: { content },
    })
    const state = play(
      [
        record('The coordinator sent a message while you were working:\nAnd two\n\nin turn\n\nAddress this before completing your current task.'),
        record('Worded some other way'),
        { type: 'user', isMeta: true, message: { content: 'The body of a skill' } },
      ],
      true,
    )

    expect(state.items.map((item) => (item.kind === 'user' ? item.tokens : item.kind))).toEqual([
      [{ kind: 'text', value: 'And two\n\nin turn' }],
      [{ kind: 'text', value: 'Worded some other way' }],
    ])
  })
})

describe('the answer on the card', () => {
  it('is known only once the agent has finished, and not for one that failed', () => {
    const working = [launch, started, launched, text('Looking.')]
    const answers = (state: PanelState) => settledLog(taskOf(state)).filter((line) => line.voice === 'answer')

    expect(answers(play(working))).toEqual([])
    expect(answers(play([...working, ended('API error', 'failed')]))).toEqual([])
    expect(answers(play([...working, ended('Looking.')]))).toMatchObject([{ text: 'Looking.' }])
  })
})

describe('a subagent report out of a past conversation', () => {
  const delivered: AgentEvent = {
    type: 'user',
    message: { content: [{ type: 'text', text: 'Another Claude session sent a message: …' }] },
    origin: { kind: 'peer', senderTaskId: 'a1', handbackReportText: '# Report\n\nTwo bugs.' },
  }

  const notified = (result: string): AgentEvent => ({
    type: 'user',
    message: {
      content: [
        {
          type: 'text',
          text: `<task-notification>\n<tool-use-id>call-1</tool-use-id>\n<status>completed</status>\n<summary>Agent "x" finished</summary>\n<result>${result}</result>\n</task-notification>`,
        },
      ],
    },
    origin: { kind: 'task-notification' },
  })

  it('is read from the message it was delivered by, and closes the card', () => {
    const state = play([launch, launched, delivered], true)

    expect(textsOf(state)).toEqual(['# Report\n\nTwo bugs.'])
    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'ok', taskId: 'a1' })
    // It is the agent's word, and no message of the person's.
    expect(state.items.some((item) => item.kind === 'user')).toBe(false)
  })

  it('is not followed by the pointer the notification after it carries', () => {
    expect(textsOf(play([launch, launched, delivered, notified(POINTER)], true))).toEqual(['# Report\n\nTwo bugs.'])
  })

  it('is read from the notification when that is where it is', () => {
    expect(textsOf(play([launch, launched, notified('All good.\n\nReally.')], true))).toEqual(['All good.\n\nReally.'])
  })

  // A phone's frame cuts what does not fit it, and the closing tags go first (see NOTIFICATION_BLOCK).
  it('survives a notification cut short', () => {
    const whole = notified('The first half') as Extract<AgentEvent, { type: 'user' }>
    const body = (whole.message.content as { text: string }[])[0]!.text
    const cut = { ...whole, message: { content: [{ type: 'text', text: body.slice(0, body.indexOf('</result>')) }] } }

    expect(textsOf(play([launch, launched, cut as AgentEvent], true))).toEqual(['The first half'])
  })

  it('may quote the tag it is wrapped in', () => {
    const report = 'The block ends with </result>, unescaped.'

    expect(textsOf(play([launch, launched, notified(report)], true))).toEqual([report])
  })

  it('comes without the words the CLI wraps it in for the model', () => {
    const result: AgentEvent = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'call-1', content: '[Subagent hand-back] …\n  All good.' }] },
      toolUseResult: { agentId: 'a1', content: [{ type: 'text', text: 'All good.' }] },
    }
    const state = play([launch, result], true)

    expect(textsOf(state)).toEqual(['All good.'])
    expect(taskOf(state).taskId).toBe('a1')
    // And an announcement after it has nothing to add.
    expect(textsOf(play([launch, result, notified('All good.')], true))).toEqual(['All good.'])
  })
})

describe("a subagent's own transcript", () => {
  it('ends with its report as an answer', () => {
    const own = { ...handback, parent_tool_use_id: undefined } as AgentEvent
    const state = play([own], true)

    expect(state.items).toMatchObject([{ kind: 'text', source: '# Report\n\nTwo bugs.' }])
  })
})
