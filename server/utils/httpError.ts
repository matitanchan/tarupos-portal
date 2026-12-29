import { createError } from 'h3'
import { ServiceError } from '../services/errors'

export function toH3Error(err: unknown) {
  if (err instanceof ServiceError) {
    return createError({
      statusCode: err.statusCode,
      statusMessage: err.code,
      data: {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      },
    })
  }

  // SEC-10: 500 エラーの内部詳細はサーバーログにのみ記録し、クライアントへは固定メッセージを返す
  console.error('[API 500]', err)
  return createError({
    statusCode: 500,
    statusMessage: 'INTERNAL_SERVER_ERROR',
    data: {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'サーバー内部エラーが発生しました。',
      },
    },
  })
}
