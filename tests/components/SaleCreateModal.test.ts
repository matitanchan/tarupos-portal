import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleCreateModal from '~/components/SaleCreateModal.vue'
import type { Circle, EventItem, Product } from '~/types/portal'

const circles: Circle[] = [
  { id: 'c1', name: '星屑アーカイブ', description: 'SF' },
  { id: 'c2', name: '蒼月ラボ', description: '技術書' },
]

const events: EventItem[] = [
  { id: 'e1', circleId: 'c1', name: 'コミケ109', date: '2026-12-30', channel: 'イベント会場', status: '開催中' },
  { id: 'e2', circleId: 'c2', name: '技術書典21', date: '2026-11-08', channel: 'イベント会場', status: '終了' },
]

const products: Product[] = [
  {
    id: 'p1',
    circleId: 'c1',
    title: '新刊A',
    type: '本',
    price: 1000,
    cost: 400,
    printRun: 100,
    code: 'A-001',
    alertThreshold: 10,
    updatedAt: '2026-12-20T00:00:00Z',
    version: 1,
  },
  {
    id: 'p2',
    circleId: 'c2',
    title: '技術書B',
    type: '本',
    price: 1800,
    cost: 650,
    printRun: 100,
    code: 'B-001',
    alertThreshold: 10,
    updatedAt: '2026-12-20T00:00:00Z',
    version: 1,
  },
]

describe('SaleCreateModal', () => {
  it('auto-fills unitPrice when product is selected and displays subtotal', async () => {
    const wrapper = mount(SaleCreateModal, {
      props: {
        open: true,
        circles,
        events,
        products,
        defaultCircleId: 'c1',
      },
    })

    await wrapper.get('input[data-testid="sale-quantity"]').setValue('3')
    expect(wrapper.get('[data-testid="sale-subtotal"]').text()).toContain('¥3,000')
  })

  it('shows validation error and does not submit when quantity is invalid', async () => {
    const wrapper = mount(SaleCreateModal, {
      props: {
        open: true,
        circles,
        events,
        products,
        defaultCircleId: 'c1',
      },
    })

    await wrapper.get('input[data-testid="sale-quantity"]').setValue('0')
    await wrapper.get('form').trigger('submit.prevent')

    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.get('[data-testid="sale-error"]').text()).toContain('数量')
  })

  it('emits submit payload with valid input', async () => {
    const wrapper = mount(SaleCreateModal, {
      props: {
        open: true,
        circles,
        events,
        products,
        defaultCircleId: 'c1',
      },
    })

    await wrapper.get('input[data-testid="sale-quantity"]').setValue('2')
    await wrapper.get('input[data-testid="sale-unit-price"]').setValue('1000')
    await wrapper.get('form').trigger('submit.prevent')

    const emitted = wrapper.emitted('submit')
    expect(emitted).toHaveLength(1)
    expect(emitted?.[0]?.[0]).toMatchObject({
      circleId: 'c1',
      eventId: 'e1',
      productId: 'p1',
      channel: 'イベント会場',
      quantity: 2,
      unitPrice: 1000,
      unitCost: 400,
    })
  })
})
