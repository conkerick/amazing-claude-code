import { useLayoutEffect, useMemo, useRef } from 'react'
import { agentWasHeard, drawnInFeed } from '../feed/build'
import { parseParagraphs } from '../feed/markdown'
import type { PanelState } from '../feed/panelState'
import { settledLog } from '../feed/tasks'
import type { DetailLine, TaskItem } from '../feed/types'
import { useCardState } from '../hooks/useCardState'
import s from './feed.module.css'
import { useT } from '../i18n'
import { Feed } from './Feed'
import { Markdown } from './items/Markdown'
import { noteText } from './items/ToolCard'
import { WorkflowRun } from './items/WorkflowRun'

interface AgentStreamViewProps {
  /** The agent currently opened by a chip - or nothing while no tab is chosen. */
  item: TaskItem | undefined
  /** What it has done so far, as a feed of its own - see PanelState.agentFeeds. */
  feed: PanelState | undefined
  /** Whether it stands on a decision of its own - see agentsWaiting. */
  waiting?: boolean
  onOpenLink: (url: string) => void
}

/**
 * The output area when a particular agent's chip is selected rather than main: its conversation, drawn by the
 * same feed as the main one. A workflow has none - its agents never reach the stream - and an old CLI may forward
 * nothing of an agent's work, so those two are shown by the log of the card.
 */
export const AgentStreamView = ({ item, feed, waiting = false, onOpenLink }: AgentStreamViewProps) => {
  if (!item) return null

  const logged = item.log.some((line) => line.voice !== 'asked')
  const shown = feed && !isWorkflow(item) && feed.items.some(drawnInFeed) && (agentWasHeard(feed) || !logged)

  // Keyed by the agent: what is open and where the reading stands belong to one of them.
  return shown ? (
    <AgentFeed key={item.id} item={item} feed={feed} waiting={waiting} onOpenLink={onOpenLink} />
  ) : (
    <AgentLogView key={item.id} item={item} waiting={waiting} onOpenLink={onOpenLink} />
  )
}

const isWorkflow = (item: TaskItem): boolean => item.workflow !== undefined || item.target === 'workflow'

/** One for every render: a fresh one each time the clock ticks would redraw the whole feed. */
const nothing = () => undefined

interface AgentScreenProps {
  item: TaskItem
  waiting: boolean
  onOpenLink: (url: string) => void
}

const AgentFeed = ({ item, feed, waiting, onOpenLink }: AgentScreenProps & { feed: PanelState }) => {
  const t = useT()
  const cards = useCardState()
  const ending = endingOf(item)

  return (
    <div className={s.agentScreen}>
      {/* Nothing is answered here: a question or a permission of the agent's stands over the input field. */}
      <Feed
        items={feed.items}
        streamingText=""
        streamingThinking=""
        streaming={item.pending}
        streamStatus={item.pending ? workingText(t, item, waiting) : ''}
        statusStalled={waiting}
        awaitingPermission={waiting}
        cards={cards}
        userLabel={t.feed.task.errand}
        onPlanDecision={nothing}
        onDismissError={nothing}
        onOpenLink={onOpenLink}
      />
      {/* Why it did not finish is said by the one who launched it, so it is not in the agent's own feed. */}
      {ending.length > 0 ? (
        <div className={s.agentEnding}>
          <LogLines lines={ending} onOpenLink={onOpenLink} />
        </div>
      ) : null}
    </div>
  )
}

const AgentLogView = ({ item, waiting, onOpenLink }: AgentScreenProps) => {
  const body = useRef<HTMLDivElement | null>(null)

  // A live agent's growing log sticks to the bottom, like the main feed - otherwise watching a working
  // agent would mean scrolling down by hand on every new step.
  useLayoutEffect(() => {
    const element = body.current
    if (!element) return
    element.scrollTop = element.scrollHeight
  }, [item.log.length, item.workflow])

  return (
    <div className={s.agentViewBody} ref={body}>
      <AgentLog item={item} waiting={waiting} onOpenLink={onOpenLink} />
    </div>
  )
}

/** The end of a log that says why the agent did not finish - nothing for one that did, or is still at work. */
const endingOf = (item: TaskItem): DetailLine[] => {
  if (item.pending || item.outcome === 'ok') return []

  const why = item.log.map((line) => line.tone === 'bad' || line.note?.kind === 'closed')
  let from = why.lastIndexOf(true)
  if (from < 0) return []
  while (why[from - 1]) from--

  return item.log.slice(from)
}

const workingText = (t: ReturnType<typeof useT>, item: TaskItem, waiting: boolean): string =>
  waiting
    ? t.stream.withElapsed(t.stream.waitingForYou, item.duration || '0.0s')
    : t.feed.agentWorking(item.duration || '0.0s')

interface AgentLogProps {
  item: TaskItem
  waiting?: boolean
  onOpenLink: (url: string) => void
}

/**
 * What an agent did, a line per step - the inside of its card in the feed (see TaskCard), and its screen or
 * window when there is no conversation of it to show.
 */
export const AgentLog = ({ item, waiting = false, onOpenLink }: AgentLogProps) => {
  const t = useT()

  return (
    <>
      {/* A workflow's fleet stands above its log: the log here is the CLI's own preamble about where the
          transcripts went, while the agents are what one opened this screen for (see WorkflowRun). */}
      {item.workflow ? <WorkflowRun run={item.workflow} id={item.id} live={item.pending} /> : null}

      <LogLines lines={isWorkflow(item) ? item.log : settledLog(item)} onOpenLink={onOpenLink} />
      {/* It ticks by the same shared tick mechanism as this agent's chip in the header (see
          tickDurations in feed/build.ts) - we simply show the same value here rather than only on the
          chip. An agent standing on a permission is not working: it says so in the words the main
          stream's line uses for the same thing. */}
      {item.pending ? <div className={s.agentViewWorking}>{workingText(t, item, waiting)}</div> : null}
    </>
  )
}

const LogLines = ({ lines, onOpenLink }: { lines: DetailLine[]; onOpenLink: (url: string) => void }) => {
  const t = useT()

  return lines.map((line, index) => {
    if (line.voice === 'asked') {
      return (
        <div key={index}>
          <div className={s.taskPromptLabel}>{t.feed.task.errand}</div>
          <div className={s.taskPrompt}>{line.text}</div>
        </div>
      )
    }

    if (line.voice === 'answer') {
      return (
        <div key={index}>
          <div className={s.taskPromptLabel}>{t.feed.task.answered}</div>
          <Spoken text={line.text} onOpenLink={onOpenLink} />
        </div>
      )
    }

    if (line.voice === 'said' && line.tone !== 'bad') return <Spoken key={index} text={line.text} onOpenLink={onOpenLink} />

    return (
      <div
        key={index}
        className={`${s.agentViewLine} ${line.tone === 'ok' ? s.agentViewOk : ''} ${line.tone === 'bad' ? s.agentViewBad : ''} ${line.tone === 'dim' ? s.agentViewDim : ''}`}
      >
        {/* A subagent returns rather than finishes - see noteText. */}
        {line.note ? noteText(t, line.note, 'task') : line.text}
      </div>
    )
  })
}

const Spoken = ({ text, onOpenLink }: { text: string; onOpenLink: (url: string) => void }) => {
  const paragraphs = useMemo(() => parseParagraphs(text), [text])

  return (
    <div className={s.taskSpoken}>
      <Markdown paragraphs={paragraphs} onOpenLink={onOpenLink} />
    </div>
  )
}
