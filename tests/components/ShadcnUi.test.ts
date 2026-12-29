import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const PORTAL_ROOT = resolve(__dirname, '../..')

describe('Batch 4 (REQ-03): Nuxt 4 app/ 構成移行 ＆ shadcn-vue コンポーネント TDD テスト', () => {
  describe('Nuxt 4 app/ ディレクトリ構成と shadcn-vue 設定', () => {
    it('app/ 配下に Nuxt 4 資産が配置され、components.json が存在する', () => {
      expect(existsSync(resolve(PORTAL_ROOT, 'app/app.vue'))).toBe(true)
      expect(existsSync(resolve(PORTAL_ROOT, 'app/pages/login.vue'))).toBe(true)
      expect(existsSync(resolve(PORTAL_ROOT, 'app/middleware/auth.global.ts'))).toBe(true)
      expect(existsSync(resolve(PORTAL_ROOT, 'components.json'))).toBe(true)
      // ルート直下の旧 pages/ は app/pages/ へ移行済みであること
      expect(existsSync(resolve(PORTAL_ROOT, 'pages'))).toBe(false)
    })
  })

  describe('cn() クラスマージユーティリティ', () => {
    it('競合する Tailwind クラスを後勝ちでマージする', () => {
      expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4')
      expect(cn('text-sm', false && 'hidden', 'font-bold')).toBe('text-sm font-bold')
    })
  })

  describe('shadcn-vue UI コンポーネント', () => {
    it('Button がスロット・バリアント・disabled 属性を正しく描画する', () => {
      const wrapper = mount(Button, {
        props: { variant: 'destructive', disabled: true },
        slots: { default: '削除する' },
      })
      expect(wrapper.text()).toBe('削除する')
      expect(wrapper.attributes('disabled')).toBeDefined()
      expect(wrapper.classes().join(' ')).toContain('bg-destructive')
    })

    it('Card 系コンポーネントがヘッダ・タイトル・本文を構造化して描画する', () => {
      const wrapper = mount({
        components: { Card, CardHeader, CardTitle, CardContent },
        template: `
          <Card>
            <CardHeader><CardTitle>サークル管理</CardTitle></CardHeader>
            <CardContent>設定内容</CardContent>
          </Card>
        `,
      })
      expect(wrapper.text()).toContain('サークル管理')
      expect(wrapper.text()).toContain('設定内容')
    })

    it('Input が v-model 入力時に update:modelValue を発行する', async () => {
      const wrapper = mount(Input, {
        props: { modelValue: '' },
      })
      await wrapper.find('input').setValue('TechlaBeyond')
      expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['TechlaBeyond'])
    })

    it('Badge と Alert がアクセシビリティ属性とバリアントを描画する', () => {
      const badge = mount(Badge, {
        props: { variant: 'secondary' },
        slots: { default: '管理者' },
      })
      expect(badge.text()).toBe('管理者')
      expect(badge.classes().join(' ')).toContain('bg-secondary')

      const alert = mount({
        components: { Alert, AlertTitle, AlertDescription },
        template: `
          <Alert variant="destructive">
            <AlertTitle>エラー</AlertTitle>
            <AlertDescription>認証に失敗しました</AlertDescription>
          </Alert>
        `,
      })
      expect(alert.find('[role="alert"]').exists()).toBe(true)
      expect(alert.text()).toContain('認証に失敗しました')
    })
  })
})
