import type { FeedItem, TaskItem } from '../../feed/types'
import { useCardState } from '../../hooks/useCardState'
import { useT } from '../../i18n'
import { AgentLog } from '../AgentStreamView'
import { Feed } from '../Feed'
import s from '../feed.module.css'
import { AgentWindow } from './AgentWindow'

interface SubagentWindowProps {
  /** The card it was opened from: its name, its errand, and its log for when there is no record to read. */
  item: TaskItem
  /** The agent's own conversation, built where the pages are kept (see the subagentLog case in App.tsx). */
  items: FeedItem[]
  /** Whether the answer has arrived at all - apart from an empty feed, or "reading" and "no record" are one screen. */
  loaded: boolean
  earlierPages: number
  onLoadEarlier?: () => void
  onOpenLink: (url: string) => void
  onClose: () => void
}

/**
 * Everything a finished subagent did, over the output area - the conversation its card keeps only a log of.
 *
 * The chip that showed the agent at work goes when it is done, and the log is a line per call. What an agent
 * did is a conversation in a file of its own, so it is shown the way a scenario's step is (see StepLog): the
 * ordinary feed, built by the ordinary reducer, with the end first and the rest behind the mark over it.
 */
export const SubagentWindow = ({
  item,
  items,
  loaded,
  earlierPages,
  onLoadEarlier,
  onOpenLink,
  onClose,
}: SubagentWindowProps) => {
  const t = useT()
  const cards = useCardState()

  return (
    <AgentWindow
      label={item.meta ? `${item.target} · ${item.meta}` : item.target}
      state={item.outcome === 'ok' ? 'done' : item.outcome === 'failed' ? 'failed' : 'dropped'}
      facts={item.duration}
      onClose={onClose}
    >
      {items.length > 0 ? (
        <div className={s.agentWindowFeed}>
          {/* Nothing here is under way and nothing can be answered, so every prop about that is empty. What
              stands on the "you" side was said by the agent that launched this one. */}
          <Feed
            items={items}
            streamingText=""
            streamingThinking=""
            streaming={false}
            streamStatus=""
            statusStalled={false}
            cards={cards}
            userLabel={t.feed.task.errand}
            onLoadEarlier={onLoadEarlier}
            earlierPages={earlierPages}
            onPlanDecision={() => undefined}
            onDismissError={() => undefined}
            onOpenLink={onOpenLink}
          />
        </div>
      ) : (
        <div className={s.agentWindowBody}>
          <div className={s.workflowNote}>{loaded ? t.feed.task.missing : t.feed.workflow.reading}</div>
          {loaded && item.prompt ? (
            <>
              <div className={s.taskPromptLabel}>{t.feed.task.errand}</div>
              <div className={s.agentWindowText}>{item.prompt}</div>
            </>
          ) : null}
          {loaded ? (
            <div className={s.taskLog}>
              <AgentLog item={item} onOpenLink={onOpenLink} />
            </div>
          ) : null}
        </div>
      )}
    </AgentWindow>
  )
}
