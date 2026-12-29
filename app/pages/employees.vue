<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  EMPLOYEE_ROLE_OPTIONS,
  generateBarcodeId,
  getEmployeeRoleLabel,
} from '~/utils/masterFormHelpers'

interface EmployeeItem {
  id: string
  name: string
  userRole: 'admin' | 'settlement' | 'user' | 'staff'
  manualId: string
  barcodeId: string
  hasPasscode: boolean
  status: 'active' | 'inactive'
  version: number
}

const employees = ref<EmployeeItem[]>([])
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)
const editingId = ref<string | null>(null)

const form = reactive({
  name: '',
  userRole: 'user' as 'admin' | 'settlement' | 'user' | 'staff',
  manualId: '',
  barcodeId: generateBarcodeId(),
  passcode: '',
  status: 'active' as 'active' | 'inactive',
})

const regenerateBarcodeId = () => {
  form.barcodeId = generateBarcodeId()
}

const resetForm = () => {
  editingId.value = null
  form.name = ''
  form.userRole = 'user'
  form.manualId = ''
  form.barcodeId = generateBarcodeId()
  form.passcode = ''
  form.status = 'active'
  errorMessage.value = null
}

const startEdit = (emp: EmployeeItem) => {
  editingId.value = emp.id
  form.name = emp.name
  form.userRole = emp.userRole === 'staff' ? 'user' : emp.userRole
  form.manualId = emp.manualId
  form.barcodeId = emp.barcodeId || generateBarcodeId()
  form.passcode = ''
  form.status = emp.status
  errorMessage.value = null
}

const loadEmployees = async () => {
  isLoading.value = true
  try {
    const res = await $fetch<{ employees: EmployeeItem[] }>('/api/employees')
    employees.value = res.employees
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '従業員一覧の取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

const handleSubmit = async () => {
  errorMessage.value = null
  const isNew = editingId.value === null
  if (isNew || form.passcode.length > 0) {
    if (!/^\d{5}$/.test(form.passcode)) {
      errorMessage.value = 'パスコードは半角数字5桁で入力してください。'
      return
    }
  }

  isSaving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      userRole: form.userRole,
      manualId: form.manualId.trim(),
      barcodeId: form.barcodeId.trim(),
      status: form.status,
      ...(form.passcode ? { passcode: form.passcode } : {}),
    }

    if (isNew) {
      await $fetch('/api/employees', { method: 'POST', body: payload })
    } else {
      await $fetch(`/api/employees/${editingId.value}`, { method: 'PATCH', body: payload })
    }
    resetForm()
    await loadEmployees()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '従業員の保存に失敗しました。'
  } finally {
    isSaving.value = false
  }
}

const handleDelete = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/employees/${id}`, { method: 'DELETE' })
    if (editingId.value === id) resetForm()
    await loadEmployees()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '従業員の削除に失敗しました。'
  }
}

onMounted(loadEmployees)
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-2xl font-bold tracking-tight text-foreground">従業員管理</h1>
          <Badge variant="secondary">アカウント共通マスタ</Badge>
        </div>
        <p class="mt-1 text-sm text-muted-foreground">
          POS ログイン用の従業員・権限（管理者 / 精算 / ユーザー）・5 桁数字パスコードを管理します。
        </p>
      </div>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <div class="grid gap-6 lg:grid-cols-12">
      <Card class="lg:col-span-5">
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingId ? '従業員を編集' : '従業員を新規登録' }}
          </CardTitle>
          <CardDescription>パスコードは半角数字 5 桁で設定してください。</CardDescription>
        </CardHeader>
        <CardContent>
          <form class="space-y-4" @submit.prevent="handleSubmit">
            <div class="space-y-1.5">
              <Label for="emp-name">従業員名</Label>
              <Input id="emp-name" v-model="form.name" placeholder="例：山田太郎" required />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <Label for="emp-role">権限ロール</Label>
                <select
                  id="emp-role"
                  v-model="form.userRole"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option v-for="opt in EMPLOYEE_ROLE_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
              </div>
              <div class="space-y-1.5">
                <Label for="emp-status">ステータス</Label>
                <select
                  id="emp-status"
                  v-model="form.status"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="active">有効</option>
                  <option value="inactive">無効</option>
                </select>
              </div>
            </div>

            <div class="space-y-1.5">
              <Label for="emp-manual-id">手入力用 ID（半角英数字・_-）</Label>
              <Input id="emp-manual-id" v-model="form.manualId" placeholder="例：1001" required />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <Label for="emp-barcode-id">バーコード ID（デフォルト自動生成）</Label>
                <Button type="button" variant="ghost" size="sm" @click="regenerateBarcodeId">
                  再生成
                </Button>
              </div>
              <Input
                id="emp-barcode-id"
                v-model="form.barcodeId"
                placeholder="例：1000-0000-0001"
                required
              />
            </div>

            <div class="space-y-1.5">
              <Label for="emp-passcode">
                パスコード（半角数字 5 桁{{ editingId ? '／変更時のみ入力' : '・必須' }}）
              </Label>
              <Input
                id="emp-passcode"
                v-model="form.passcode"
                type="password"
                inputmode="numeric"
                maxlength="5"
                pattern="\d{5}"
                placeholder="00000"
                :required="!editingId"
              />
            </div>

            <div class="flex gap-2">
              <Button type="submit" class="flex-1" :disabled="isSaving">
                {{ isSaving ? '保存中...' : editingId ? '更新する' : '登録する' }}
              </Button>
              <Button v-if="editingId" type="button" variant="outline" @click="resetForm">
                キャンセル
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card class="lg:col-span-7">
        <CardHeader>
          <CardTitle class="text-base">登録済み従業員一覧（{{ employees.length }} 件）</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="isLoading" class="text-sm text-muted-foreground">読み込み中...</p>
          <p v-else-if="employees.length === 0" class="text-sm text-muted-foreground">
            登録済みの従業員はまだありません。
          </p>
          <div v-else class="divide-y">
            <div
              v-for="emp in employees"
              :key="emp.id"
              class="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-medium text-foreground">{{ emp.name }}</span>
                  <Badge :variant="emp.userRole === 'admin' ? 'default' : 'secondary'">
                    {{ getEmployeeRoleLabel(emp.userRole) }}
                  </Badge>
                  <Badge v-if="emp.status === 'inactive'" variant="outline">無効</Badge>
                </div>
                <p class="mt-1 font-mono text-xs text-muted-foreground">
                  手入力ID: {{ emp.manualId }} / バーコード: {{ emp.barcodeId || '-' }} / PIN:
                  {{ emp.hasPasscode ? '設定済み' : '未設定' }}
                </p>
              </div>
              <div class="flex gap-2">
                <Button variant="outline" size="sm" @click="startEdit(emp)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDelete(emp.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
