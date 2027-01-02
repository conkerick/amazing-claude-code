import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '../../i18n'
import s from '../feed.module.css'

interface AgentWindowProps {
  label: string
  /** The dot before the label, as the agent's line in a fleet has it: running, done, failed, dropped. */
  state: string
  facts: string
  model?: string
  onClose: () => void
  children: ReactNode
}

/**
 * The frame of a window over the output area about one agent - a fleet's (WorkflowAgentView) or a subagent's
 * own (SubagentWindow). What it holds differs; where it stands and the ways out of it do not.
 */
export const AgentWindow = ({ label, state, facts, model, onClose, children }: AgentWindowProps) => {
  const t = useT()
  const frame = useRef<HTMLDivElement | null>(null)

  // Off the button it was opened with: left there, Space meant to scroll the window would press it again.
  useEffect(() => frame.current?.focus(), [])

  /*
   * Escape closes it, in the capture phase and ahead of the panel's own handler - which would stop the
   * turn instead, exactly as the search window and the confirm dialog guard against (see Search.tsx).
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.key !== 'Escape') return
      // A window over this one (the search, a question) is closed first, by its own handler.
      if (document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  return (
    <>
      {/* Clicking beside the window closes it, like the menus - and the shade says the feed is still
          there rather than replaced. */}
      <div className={s.agentScrim} onClick={onClose} />
      <div className={s.agentWindow} ref={frame} tabIndex={-1} role="dialog" aria-label={label}>
        <div className={s.agentWindowHead}>
          <span className={s.agentWindowDot} data-state={state} aria-hidden="true" />
          <span className={s.agentWindowLabel}>{label}</span>
          <span className={s.agentWindowFacts}>{facts}</span>
          <div className={s.spacer} />
          {/* The model is worth a word here and nowhere else: on the line it would be one fact too many
              in a column of forty, and in the window it answers "who was this run by". */}
          {model ? <span className={s.agentWindowModel}>{model}</span> : null}
          <button type="button" className={s.agentWindowClose} onClick={onClose} aria-label={t.common.close}>
            ×
          </button>
        </div>

        {children}
      </div>
    </>
  )
}
