import type { MenuOption } from './components/Menu'
import type { Dict } from './i18n/en'

/**
 * Which key sends a message out of the input field.
 *
 * `enter` - Enter sends, Shift+Enter breaks the line: what the panel has always done and what a terminal
 * does. `modEnter` - Cmd/Ctrl+Enter sends and a bare Enter breaks the line, which is how a person who
 * writes their prompts as several paragraphs wants it: with Enter sending, every list they type goes out
 * halfway through.
 *
 * Machine-wide, like the layout of the field it belongs to (see ClaudePreferences). The client behind the
 * relay obeys it on a computer and cannot set it - see [remoteSendKey].
 */
export type SendKey = 'enter' | 'modEnter'

/** The shell sends the choice straight out of the settings - an old or foreign value counts as Enter. */
export const normalizeSendKey = (value: string | undefined): SendKey => (value === 'modEnter' ? 'modEnter' : 'enter')

/**
 * Whether the modifier key is spelled Cmd or Ctrl here.
 *
 * Asked of the browser rather than of the IDE, unlike a voice hotkey's caps (see HotkeyCaps): the panel
 * is drawn by the embedded Chromium on the very machine the IDE runs on, so its own user agent knows the
 * system - the same road the clipboard bridge takes for Linux. The word rather than ⌘: the sign is not in
 * the panel's font, and one that falls through to whatever the system has sits in the middle of a line at
 * a size and weight of its own.
 */
export const modifierName = (): string => (onMac() ? 'Cmd' : 'Ctrl')

/** Whether the panel is drawn on a Mac - asked of the browser, for the reason given above. */
export const onMac = (): boolean => typeof navigator !== 'undefined' && /mac/i.test(navigator.userAgent)

/** Both keys as they are written beside their option, and in the Send button's tooltip. */
export const sendKeyCap = (key: SendKey): string => (key === 'modEnter' ? `${modifierName()}+Enter` : 'Enter')

/**
 * The two options, named by the key itself - and with no `key` tag beside the name: the tag would print
 * the same word twice in one row, which is the panel's own rule about a hover repeating what it hangs on,
 * one step further in.
 */
export const sendKeyOptions = (t: Dict): MenuOption[] => [
  { id: 'enter', label: t.sendKey.enter, sub: t.sendKey.enterSub },
  { id: 'modEnter', label: t.sendKey.modEnter(modifierName()), sub: t.sendKey.modEnterSub },
]

/** The right-hand side of the row in the settings list - the key itself, not a sentence about it. */
export const sendKeySummary = (key: SendKey): string => sendKeyCap(key)

/**
 * The key that sends in the client behind the relay, which is a phone's screen and also a page open on a laptop.
 *
 * Cmd/Ctrl+Enter sends everywhere: only a real keyboard has it. A bare Enter sends only where the desk says
 * so and the page is on a computer - on a phone it is the one key there is for a new line. `desk` is
 * undefined until the IDE says, and for good when the plugin is older than the page.
 */
export const remoteSendKey = (desk: SendKey | undefined, computer: boolean): SendKey =>
  desk === 'enter' && computer ? 'enter' : 'modEnter'

/**
 * Whether this page is on a computer. No browser says whether there is a real keyboard, so the pointer is
 * asked instead. Android is ruled out by name: with a mouse or a stylus it may answer like a laptop while
 * the typing is still done on the glass.
 */
export const onComputer = (): boolean =>
  window.matchMedia('(hover: hover) and (pointer: fine)').matches && !/android/i.test(navigator.userAgent)

/** What a press of Enter does in the field, all cases in one place. */
type EnterAction = 'send' | 'newline'

/**
 * Enter, read against the choice above. The rule is here rather than in the composer's key handler
 * because it breaks silently: a wrong answer either sends half a sentence or leaves a field that cannot
 * send at all, and neither shows up until somebody is mid-message.
 *
 * With Enter sending, Cmd/Ctrl+Enter sends too - it is what the other half of the setting is bound to,
 * and a person who has learned it there must not find it dead here. With Cmd/Ctrl+Enter sending, every
 * other Enter breaks the line, Shift+Enter included: there is nothing else left for it to mean.
 */
export const enterAction = (
  key: SendKey,
  event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
): EnterAction => {
  const mod = event.metaKey || event.ctrlKey

  if (key === 'modEnter') return mod ? 'send' : 'newline'
  return event.shiftKey && !mod ? 'newline' : 'send'
}

/**
 * Enter in the client behind the relay. `list` is an open hint with something in it still to pick: on a computer
 * a bare Enter is the list's whichever key sends, as in the panel. On a phone the list is picked with a finger,
 * and Enter stays a new line.
 */
export const remoteEnterAction = (
  desk: SendKey | undefined,
  computer: boolean,
  list: boolean,
  event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
): EnterAction | 'pick' =>
  computer && list && !event.metaKey && !event.ctrlKey ? 'pick' : enterAction(remoteSendKey(desk, computer), event)
