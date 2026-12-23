import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { MetaItem } from '../../feed/types'
import { MetaRow } from './Rows'

vi.mock('../../bridge', () => ({ send: vi.fn(), isInsideIde: () => false }))

const row = (item: Partial<MetaItem>): string =>
  renderToStaticMarkup(<MetaRow item={{ id: 'meta-1', kind: 'meta', stats: [], ...item }} />).replace(/<[^>]+>/g, '')

const spend = { input: 893_629, output: 3_989, costUsd: 0.3 }

it('puts what the turn spent after how it ended', () => {
  expect(row({ outcome: { state: 'worked', duration: '17m 18s' }, spend })).toBe(
    'Worked 17m 18s · 893.6k in / 4.0k out / ~$0.30',
  )
  expect(row({ outcome: { state: 'stopped', duration: '' }, spend: { input: 900, output: 12 } })).toBe(
    'Stopped by you · 900 in / 12 out',
  )
})

it('stays as it was with nothing to say about it', () => {
  expect(row({ outcome: { state: 'worked', duration: '17m 18s' } })).toBe('Worked 17m 18s')
})
