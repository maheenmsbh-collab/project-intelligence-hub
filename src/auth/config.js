export const cognitoRegion = import.meta.env.VITE_COGNITO_REGION || ''
export const cognitoUserPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID || ''
export const cognitoClientId = import.meta.env.VITE_COGNITO_CLIENT_ID || ''
export const hasCognitoConfig = Boolean(cognitoRegion && cognitoUserPoolId && cognitoClientId)
export const localDemoMode = import.meta.env.DEV &&
  import.meta.env.VITE_DEMO_AUTH !== 'false' &&
  (import.meta.env.VITE_DEMO_AUTH === 'true' || !hasCognitoConfig)

export const authStorageKey = 'orbit-cognito-session'
export const demoUserStorageKey = 'orbit-demo-user'
