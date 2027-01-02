import type { AgentModelUsage, AgentUsage } from '../protocol'

/**
 * What a turn - or the whole work asked for - went through: the figures beside "Worked 17m 18s".
 *
 * The CLI says it in two ways, and neither is the answer alone. A result's `usage` is this turn's, but only
 * its main thread: the subagents are not in it, and neither is a price. `modelUsage` has everything, but as a
 * running total of the conversation - and that total does not start where the panel's own count does. A
 * conversation resumed carries on from the total its process saved on the way out, and a process that was
 * killed saved nothing: the count goes back to an older figure, or to zero (measured on 2.1.357). So the IDE
 * says when a process comes up, and what it was given to continue (processStarted in protocol.ts).
 *
 * So a turn's spend is what the totals grew by, and only where the growth can be vouched for. Where it cannot,
 * the row goes without a price rather than with somebody else's: the money of a whole day under one question
 * is worse than no figure at all.
 */
export type SpendTotals = Record<string, AgentModelUsage>

export interface Spend {
  /** Everything sent to the model, the cache included: `input_tokens` alone is a dozen on an ordinary turn. */
  input: number
  output: number
  /** The CLI's estimate, not a bill. Absent when it has no price for a model used or the turn cannot be told apart. */
  costUsd?: number
}

/** One count under its two names: in the running totals, and in a turn's own usage. */
const COUNTS = [
  ['inputTokens', 'input_tokens'],
  ['cacheReadInputTokens', 'cache_read_input_tokens'],
  ['cacheCreationInputTokens', 'cache_creation_input_tokens'],
  ['outputTokens', 'output_tokens'],
] as const

type Count = (typeof COUNTS)[number][0]

const grownBy = (base: SpendTotals, totals: SpendTotals, model: string, count: Count | 'costUSD'): number =>
  (totals[model]?.[count] ?? 0) - (base[model]?.[count] ?? 0)

const grownInAll = (base: SpendTotals, totals: SpendTotals, count: Count): number =>
  Object.keys(totals).reduce((sum, model) => sum + grownBy(base, totals, model, count), 0)

/** Whether [totals] can be [base] with this turn on top: nothing shrank, and the turn's own usage fits in the growth. */
const continues = (base: SpendTotals, totals: SpendTotals, usage: AgentUsage): boolean =>
  Object.keys(base).every((model) => model in totals) &&
  Object.keys(totals).every(
    (model) =>
      grownBy(base, totals, model, 'costUSD') >= 0 &&
      COUNTS.every(([count]) => grownBy(base, totals, model, count) >= 0),
  ) &&
  COUNTS.every(([count, own]) => grownInAll(base, totals, count) >= (usage[own] ?? 0))

/**
 * Where the totals stood when this turn began, or undefined when there is no telling.
 *
 * [base] is the last total the panel saw. When the new one does not carry on from it - or there is none, after a
 * process raised over a conversation already written - one case is still certain: totals equal to the turn's own
 * usage hold this turn and nothing else, so the count started from zero.
 */
export const spendStart = (
  base: SpendTotals | undefined,
  totals: SpendTotals | undefined,
  usage: AgentUsage | undefined,
): SpendTotals | undefined => {
  if (!totals || !usage) return undefined
  if (base && continues(base, totals, usage)) return base

  return COUNTS.every(([count, own]) => grownInAll({}, totals, count) === (usage[own] ?? 0)) ? {} : undefined
}

/** What was spent between two totals - see [spendStart] for where the first of them comes from. */
export const spendSince = (base: SpendTotals, totals: SpendTotals): Spend | undefined => {
  const output = grownInAll(base, totals, 'outputTokens')
  const input =
    grownInAll(base, totals, 'inputTokens') +
    grownInAll(base, totals, 'cacheReadInputTokens') +
    grownInAll(base, totals, 'cacheCreationInputTokens')
  if (input + output <= 0) return undefined

  const used = Object.keys(totals).filter((model) => COUNTS.some(([count]) => grownBy(base, totals, model, count) > 0))
  // The CLI prices a model it does not know by a guess of its own and says so here (`unknown`). One such model
  // takes the price off the whole row: a sum of the parts that are known would read as the price of it all.
  const priced = used.every((model) => totals[model]?.costBasis === 'list' || totals[model]?.costBasis === 'managed')
  if (!priced) return { input, output }

  return { input, output, costUsd: used.reduce((sum, model) => sum + grownBy(base, totals, model, 'costUSD'), 0) }
}

/** The turn by its own usage: the main thread alone, and no price. */
export const spendOfUsage = (usage: AgentUsage | undefined): Spend | undefined => {
  const output = usage?.output_tokens ?? 0
  const input =
    (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0)

  return input + output > 0 ? { input, output } : undefined
}
