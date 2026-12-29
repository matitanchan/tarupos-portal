export type ServiceErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'PASSKEY_REQUIRED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'EXPIRED'
  | 'VALIDATION_ERROR'

export class ServiceError extends Error {
  readonly code: ServiceErrorCode
  readonly statusCode: number
  readonly details?: unknown

  constructor(code: ServiceErrorCode, message: string, details?: unknown) {
    super(`${code}: ${message}`)
    this.name = 'ServiceError'
    this.code = code
    this.details = details
    switch (code) {
      case 'UNAUTHORIZED':
        this.statusCode = 401
        break
      case 'FORBIDDEN':
      case 'PASSKEY_REQUIRED':
        this.statusCode = 403
        break
      case 'NOT_FOUND':
        this.statusCode = 404
        break
      case 'CONFLICT':
        this.statusCode = 409
        break
      case 'EXPIRED':
        this.statusCode = 410
        break
      case 'VALIDATION_ERROR':
        this.statusCode = 422
        break
    }
  }
}
