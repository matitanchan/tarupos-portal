import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ContextSwitcher from '~/components/ContextSwitcher.vue'

const circles = [
  { id: 'c1', name: '星屑アーカイブ', description: 'オリジナルSF' },
  { id: 'c2', name: '蒼月ラボ', description: '技術書・ガジェット' },
]

describe('ContextSwitcher', () => {
  it('renders all-circles option and each circle option', () => {
    const wrapper = mount(ContextSwitcher, {
      props: {
        modelValue: 'all',
        circles,
      },
    })

    const options = wrapper.findAll('option')
    expect(options).toHaveLength(3)
    expect(options[0]?.text()).toContain('すべてのサークル')
    expect(options[1]?.text()).toContain('星屑アーカイブ')
    expect(options[2]?.text()).toContain('蒼月ラボ')
  })

  it('emits update:modelValue when selection changes', async () => {
    const wrapper = mount(ContextSwitcher, {
      props: {
        modelValue: 'all',
        circles,
      },
    })

    await wrapper.get('select').setValue('c2')
    expect(wrapper.emitted('update:modelValue')).toEqual([['c2']])
  })
})
