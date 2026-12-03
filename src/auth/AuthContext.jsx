import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  CognitoIdentityProviderClient,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  ResendConfirmationCodeCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider'
import { authStorageKey, cognitoClientId, cognitoRegion, demoUserStorageKey, hasCognitoConfig, localDemoMode } from './config'

const AuthContext = createContext(null)
const client = hasCognitoConfig ? new CognitoIdentityProviderClient({ region: cognitoRegion }) : null
const signedOutKey = 'orbit-demo-signed-out'

function decodeToken(token) {
  try {
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')))
  } catch {
    return {}
  }
}

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(authStorageKey) || 'null')
  } catch {
    sessionStorage.removeItem(authStorageKey)
    return null
  }
}

function currentUser(session) {
  const claims = decodeToken(session?.idToken || session?.accessToken || '')
  return {
    id: claims.sub || '',
    name: claims.name || claims['cognito:username'] || claims.username || '',
    email: claims.email || '',
  }
}

function storeSession(result, previousRefreshToken) {
  const tokens = result.AuthenticationResult
  if (!tokens?.AccessToken) {
    throw new Error('Cognito did not return an access token. Additional sign-in verification may be required.')
  }
  const session = {
    accessToken: tokens.AccessToken,
    idToken: tokens.IdToken || '',
    refreshToken: tokens.RefreshToken || previousRefreshToken || '',
    expiresAt: Date.now() + (tokens.ExpiresIn || 3600) * 1000,
  }
  sessionStorage.setItem(authStorageKey, JSON.stringify(session))
  return session
}

async function refreshSession(session) {
  if (!client || !session?.refreshToken) return null
  const result = await client.send(new InitiateAuthCommand({
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    ClientId: cognitoClientId,
    AuthParameters: { REFRESH_TOKEN: session.refreshToken },
  }))
  return storeSession(result, session.refreshToken)
}

let refreshInFlight
export async function getValidAccessToken() {
  if (localDemoMode) return ''
  const saved = loadSession()
  if (!saved) return ''
  if (saved.expiresAt > Date.now() + 60_000) return saved.accessToken
  if (!saved.refreshToken) {
    sessionStorage.removeItem(authStorageKey)
    window.dispatchEvent(new Event('orbit:unauthorized'))
    return ''
  }
  try {
    refreshInFlight ||= refreshSession(saved)
    const renewed = await refreshInFlight
    window.dispatchEvent(new Event('orbit:session-refreshed'))
    return renewed?.accessToken || ''
  } catch {
    sessionStorage.removeItem(authStorageKey)
    window.dispatchEvent(new Event('orbit:unauthorized'))
    return ''
  } finally {
    refreshInFlight = undefined
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => localDemoMode
    ? (sessionStorage.getItem(signedOutKey) === 'true' ? null : { demoUserId: sessionStorage.getItem(demoUserStorageKey) || 'm1' })
    : loadSession())
  const [isLoading, setIsLoading] = useState(!localDemoMode)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (localDemoMode) return
    let active = true
    async function restore() {
      const saved = loadSession()
      if (!saved) {
        setIsLoading(false)
        return
      }
      if (saved.expiresAt > Date.now() + 60_000) {
        setSession(saved)
        setIsLoading(false)
        return
      }
      try {
        const renewed = await refreshSession(saved)
        if (active) setSession(renewed)
      } catch {
        sessionStorage.removeItem(authStorageKey)
        if (active) setSession(null)
      } finally {
        if (active) setIsLoading(false)
      }
    }
    restore()
    return () => { active = false }
  }, [])

  const signIn = useCallback(async ({ email, password, demoUserId = 'm1' }) => {
    setAuthError('')
    if (localDemoMode) {
      sessionStorage.removeItem(signedOutKey)
      sessionStorage.setItem(demoUserStorageKey, demoUserId)
      setSession({ demoUserId })
      return
    }
    if (!client) throw new Error('Set VITE_COGNITO_REGION, VITE_COGNITO_USER_POOL_ID, and VITE_COGNITO_CLIENT_ID to enable sign-in.')
    try {
      const result = await client.send(new InitiateAuthCommand({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: cognitoClientId,
        AuthParameters: { USERNAME: email.trim(), PASSWORD: password },
      }))
      const next = storeSession(result)
      setSession(next)
    } catch (error) {
      setAuthError(error.message || 'Unable to sign in.')
      throw error
    }
  }, [])

  const signUp = useCallback(async ({ name, email, password }) => {
    if (!client) throw new Error('Cognito is not configured for this frontend.')
    setAuthError('')
    try {
      await client.send(new SignUpCommand({
        ClientId: cognitoClientId,
        Username: email.trim(),
        Password: password,
        UserAttributes: [
          { Name: 'email', Value: email.trim() },
          { Name: 'name', Value: name.trim() },
        ],
      }))
    } catch (error) {
      setAuthError(error.message || 'Unable to create the account.')
      throw error
    }
  }, [])

  const confirmSignUp = useCallback(async ({ email, code }) => {
    if (!client) throw new Error('Cognito is not configured for this frontend.')
    await client.send(new ConfirmSignUpCommand({
      ClientId: cognitoClientId,
      Username: email.trim(),
      ConfirmationCode: code.trim(),
    }))
  }, [])

  const resendConfirmation = useCallback(async (email) => {
    if (!client) throw new Error('Cognito is not configured for this frontend.')
    await client.send(new ResendConfirmationCodeCommand({
      ClientId: cognitoClientId,
      Username: email.trim(),
    }))
  }, [])

  const signOut = useCallback(() => {
    sessionStorage.removeItem(authStorageKey)
    if (localDemoMode) {
      sessionStorage.removeItem(demoUserStorageKey)
      sessionStorage.setItem(signedOutKey, 'true')
    }
    setSession(null)
    setAuthError('')
  }, [])

  useEffect(() => {
    function handleUnauthorized() {
      signOut()
    }
    function handleSessionRefreshed() {
      setSession(loadSession())
    }
    window.addEventListener('orbit:unauthorized', handleUnauthorized)
    window.addEventListener('orbit:session-refreshed', handleSessionRefreshed)
    return () => {
      window.removeEventListener('orbit:unauthorized', handleUnauthorized)
      window.removeEventListener('orbit:session-refreshed', handleSessionRefreshed)
    }
  }, [signOut])

  const value = useMemo(() => ({
    session,
    token: session?.accessToken || '',
    user: localDemoMode ? { id: session?.demoUserId || '', name: '', email: '' } : currentUser(session),
    isAuthenticated: Boolean(session?.accessToken || session?.demoUserId),
    isLoading,
    authError,
    localDemoMode,
    signIn,
    signUp,
    confirmSignUp,
    resendConfirmation,
    signOut,
  }), [session, isLoading, authError, signIn, signUp, confirmSignUp, resendConfirmation, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
