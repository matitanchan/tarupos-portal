import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AnalyticsFilterBar from '~/components/AnalyticsFilterBar.vue'
import type { EventItem } from '~/types/portal'

const events: EventItem[] = [
  { id: 'e1', circleId: 'c1', name: 'コミケ109', date: '2026-12-30', channel: 'イベント会場', status: '開催中' },
  { id: 'e2', circleId: 'c2', name: '技術書典21', date: '2026-11-08', channel: 'イベント会場', status: '終了' },
]

describe('AnalyticsFilterBar', () => {
  it('renders event options and emits update:eventId on selection', async () => {
    const wrapper = mount(AnalyticsFilterBar, {
      props: {
        events,
        eventId: 'all',
        dateFrom: '',
        dateTo: '',
      },
    })

    const options = wrapper.findAll('select[data-testid="event-filter"] option')
    expect(options).toHaveLength(3)
    expect(options[1]?.text()).toContain('コミケ109')

    await wrapper.get('select[data-testid="event-filter"]').setValue('e1')
    expect(wrapper.emitted('update:eventId')).toEqual([['e1']])
  })

  it('emits dateFrom and dateTo updates', async () => {
    const wrapper = mount(AnalyticsFilterBar, {
      props: {
        events,
        eventId: 'all',
        dateFrom: '',
        dateTo: '',
      },
    })

    await wrapper.get('input[data-testid="date-from"]').setValue('2026-12-01')
    await wrapper.get('input[data-testid="date-to"]').setValue('2026-12-31')

    expect(wrapper.emitted('update:dateFrom')).toEqual([['2026-12-01']])
    expect(wrapper.emitted('update:dateTo')).toEqual([['2026-12-31']])
  })

  it('emits reset when reset button is clicked', async () => {
    const wrapper = mount(AnalyticsFilterBar, {
      props: {
        events,
        eventId: 'e1',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
      },
    })

    await wrapper.get('button[data-testid="filter-reset"]').trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })
})
