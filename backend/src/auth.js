import { createRemoteJWKSet, jwtVerify } from 'jose'

const remoteKeySets = new Map()

function cognitoConfiguration() {
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION
  const userPoolId = process.env.COGNITO_USER_POOL_ID
  const issuer = process.env.COGNITO_ISSUER || (region && userPoolId
    ? `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`
    : undefined)
  const clientId = process.env.COGNITO_CLIENT_ID
  if (!issuer || !clientId) throw new Error('COGNITO_ISSUER (or AWS_REGION and COGNITO_USER_POOL_ID) and COGNITO_CLIENT_ID are required for JWT authentication.')
  return { issuer, clientId, jwksUrl: process.env.COGNITO_JWKS_URL || `${issuer}/.well-known/jwks.json` }
}

function remoteKeySet(url) {
  if (!remoteKeySets.has(url)) remoteKeySets.set(url, createRemoteJWKSet(new URL(url)))
  return remoteKeySets.get(url)
}

export async function verifyCognitoAccessToken(token, { issuer, clientId, keySet, jwksUrl } = {}) {
  const configured = issuer && clientId ? { issuer, clientId, jwksUrl } : cognitoConfiguration()
  const verifier = keySet || remoteKeySet(configured.jwksUrl)
  const { payload } = await jwtVerify(token, verifier, {
    issuer: configured.issuer,
    algorithms: ['RS256'],
    clockTolerance: 5,
    requiredClaims: ['exp', 'iat'],
  })
  if (payload.token_use !== 'access' || payload.client_id !== configured.clientId || typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('JWT is not a valid Cognito access token for this application.')
  }
  return {
    userId: payload.sub,
    username: typeof payload.username === 'string' ? payload.username : '',
    isAdmin: Array.isArray(payload['cognito:groups']) && payload['cognito:groups'].includes('hub-admins'),
  }
}

export async function authenticateRequest(event) {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]))
  const demoUserId = headers['x-demo-user-id']
  if (
    demoUserId &&
    process.env.ALLOW_DEMO_AUTH === 'true' &&
    process.env.NODE_ENV !== 'production' &&
    (process.env.DB_ADAPTER || 'json') === 'json'
  ) {
    return { userId: demoUserId, localDemo: true }
  }

  const match = /^Bearer\s+([^\s]+)$/i.exec(headers.authorization || '')
  if (!match) {
    const error = new Error('Sign in is required for this request.')
    error.status = 401
    error.code = 'UNAUTHENTICATED'
    throw error
  }
  try {
    return await verifyCognitoAccessToken(match[1])
  } catch {
    const error = new Error('The access token is invalid or expired.')
    error.status = 401
    error.code = 'INVALID_TOKEN'
    throw error
  }
}
