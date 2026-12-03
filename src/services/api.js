import { getValidAccessToken } from '../auth/AuthContext'
import { demoUserStorageKey, localDemoMode } from '../auth/config'

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:3001' : '')

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  if (!API_URL) throw new ApiError('Set VITE_API_URL to the deployed HTTPS API endpoint.', 0, 'API_NOT_CONFIGURED')
  const accessToken = await getValidAccessToken()
  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        ...(localDemoMode ? { 'x-demo-user-id': sessionStorage.getItem(demoUserStorageKey) || 'm1' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    const help = import.meta.env.DEV ? ' Start the local API with npm run dev:api.' : ''
    throw new ApiError(`Unable to connect to the API at ${API_URL}.${help}`, 0, 'API_UNAVAILABLE')
  }

  if (response.status === 204) return null
  let result
  try {
    result = await response.json()
  } catch {
    throw new ApiError('The API returned an invalid response.', response.status, 'INVALID_RESPONSE')
  }
  if (!response.ok) {
    if (response.status === 401 && !localDemoMode) window.dispatchEvent(new Event('orbit:unauthorized'))
    throw new ApiError(result.error?.message || `Request failed (${response.status}).`, response.status, result.error?.code || 'REQUEST_FAILED')
  }
  return result.data
}
