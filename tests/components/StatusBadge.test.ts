import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import StatusBadge from '~/components/StatusBadge.vue'

describe('StatusBadge', () => {
  it('renders label text and applies warning styling', () => {
    const wrapper = mount(StatusBadge, {
      props: {
        label: '残少',
        variant: 'warning',
      },
    })

    expect(wrapper.text()).toBe('残少')
    expect(wrapper.classes().join(' ')).toContain('amber')
  })

  it('renders danger styling for conflict status', () => {
    const wrapper = mount(StatusBadge, {
      props: {
        label: '競合あり',
        variant: 'danger',
      },
    })

    expect(wrapper.text()).toBe('競合あり')
    expect(wrapper.classes().join(' ')).toContain('red')
  })
})
