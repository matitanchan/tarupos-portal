import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AuthCard from '~/components/AuthCard.vue'

describe('AuthCard', () => {
  it('shows Google login button and hides greeting when unauthenticated', () => {
    const wrapper = mount(AuthCard, {
      props: {
        isAuthenticated: false,
        displayName: 'ユーザー',
        isLoading: false,
        error: null,
      },
    })

    expect(wrapper.text()).toContain('Googleでログイン')
    expect(wrapper.text()).not.toContain('Hello,')
  })

  it('emits login event when login button is clicked', async () => {
    const wrapper = mount(AuthCard, {
      props: {
        isAuthenticated: false,
        displayName: 'ユーザー',
        isLoading: false,
        error: null,
      },
    })

    await wrapper.get('button[data-testid="login-button"]').trigger('click')
    expect(wrapper.emitted('login')).toHaveLength(1)
  })

  it('disables login button while loading', () => {
    const wrapper = mount(AuthCard, {
      props: {
        isAuthenticated: false,
        displayName: 'ユーザー',
        isLoading: true,
        error: null,
      },
    })

    const button = wrapper.get('button[data-testid="login-button"]')
    expect((button.element as HTMLButtonElement).disabled).toBe(true)
    expect(button.text()).toContain('ログイン中')
  })

  it('displays error message when error is set', () => {
    const wrapper = mount(AuthCard, {
      props: {
        isAuthenticated: false,
        displayName: 'ユーザー',
        isLoading: false,
        error: '許可されていないアカウントです。',
      },
    })

    expect(wrapper.get('[data-testid="error-message"]').text()).toContain(
      '許可されていないアカウントです。',
    )
  })

  it('shows Hello greeting and logout button when authenticated', async () => {
    const wrapper = mount(AuthCard, {
      props: {
        isAuthenticated: true,
        displayName: '山田 太郎',
        email: 'taro@example.com',
        isLoading: false,
        error: null,
      },
    })

    expect(wrapper.text()).toContain('Hello, 山田 太郎')
    expect(wrapper.text()).toContain('taro@example.com')

    await wrapper.get('button[data-testid="logout-button"]').trigger('click')
    expect(wrapper.emitted('logout')).toHaveLength(1)
  })
})
