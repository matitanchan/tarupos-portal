export const ALLOWED_POS_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'pos:stores:read',
  'pos:events:read',
  'pos:terminals:register',
] as const

export type AllowedPosScope = (typeof ALLOWED_POS_SCOPES)[number]

const ALLOWED_SCOPE_SET = new Set<string>(ALLOWED_POS_SCOPES)

export function filterAllowedScopes(requestedScopes: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of requestedScopes) {
    const scope = raw.trim()
    if (ALLOWED_SCOPE_SET.has(scope) && !seen.has(scope)) {
      seen.add(scope)
      result.push(scope)
    }
  }
  return result
}

export function hasRequiredScopes(
  grantedScopes: readonly string[],
  requiredScopes: readonly string[],
): boolean {
  if (requiredScopes.length === 0) return true
  const grantedSet = new Set(grantedScopes)
  return requiredScopes.every(s => grantedSet.has(s))
}
