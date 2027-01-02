import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../protocol'
import { reducePanel } from './build'
import { initialPanelState, type PanelState } from './panelState'
import { buildAgentTabs } from './streamStatus'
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
    expect(textsOf(state)).toEqual(['One.'])
    // Hidden when it finished, it is in the header again while it works.
    expect(buildAgentTabs(state, [], new Set(['call-1']))).toHaveLength(1)
  })

  it('adds its second report to the first', () => {
    const state = play([...first, send, restarted, sent, bash, text('Two.'), ended('Two.')])

    expect(tasksOf(state)).toHaveLength(1)
    expect(taskOf(state)).toMatchObject({ pending: false, outcome: 'ok' })
    expect(textsOf(state)).toEqual(['One.', 'Bash: git status', 'Two.'])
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
