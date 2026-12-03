import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { authenticateRequest, verifyCognitoAccessToken } from '../src/auth.js'
import { handler } from '../src/handlers/api.js'
import { resetDatabase } from '../src/api.js'

const issuer = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_example'
const clientId = 'public-client'
const { privateKey, publicKey } = await generateKeyPair('RS256')
const publicJwk = await exportJWK(publicKey)
publicJwk.kid = 'test-key'
publicJwk.alg = 'RS256'
publicJwk.use = 'sig'
const keySet = createLocalJWKSet({ keys: [publicJwk] })

async function token(overrides = {}, signingKey = privateKey, subject = 'user-123') {
  return new SignJWT({
    token_use: 'access',
    client_id: clientId,
    username: 'member@example.test',
    ...overrides,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(issuer)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(signingKey)
}

test('Cognito access token verifier requires issuer, signature, app client and access-token use', async () => {
  const validToken = await token()
  const caller = await verifyCognitoAccessToken(validToken, { issuer, clientId, keySet })
  assert.deepEqual(caller, { userId: 'user-123', username: 'member@example.test', isAdmin: false })

  const idToken = await token({ token_use: 'id' })
  const wrongClientToken = await token({ client_id: 'different-client' })
  const adminToken = await token({ 'cognito:groups': ['hub-admins'] })
  const otherKey = await generateKeyPair('RS256')
  const invalidSignature = await token({}, otherKey.privateKey)
  await assert.rejects(() => verifyCognitoAccessToken(idToken, { issuer, clientId, keySet }))
  await assert.rejects(() => verifyCognitoAccessToken(wrongClientToken, { issuer, clientId, keySet }))
  await assert.rejects(() => verifyCognitoAccessToken(invalidSignature, { issuer, clientId, keySet }))
  await assert.rejects(() => verifyCognitoAccessToken(validToken, { issuer: `${issuer}/wrong`, clientId, keySet }))
  assert.equal((await verifyCognitoAccessToken(adminToken, { issuer, clientId, keySet })).isAdmin, true)
})

test('demo identity is accepted only for non-production JSON development', async () => {
  const previous = {
    allow: process.env.ALLOW_DEMO_AUTH,
    environment: process.env.NODE_ENV,
    adapter: process.env.DB_ADAPTER,
  }
  process.env.ALLOW_DEMO_AUTH = 'true'
  process.env.NODE_ENV = 'development'
  process.env.DB_ADAPTER = 'json'
  try {
    assert.deepEqual(await authenticateRequest({ headers: { 'x-demo-user-id': 'm1' } }), { userId: 'm1', localDemo: true })

    process.env.NODE_ENV = 'production'
    await assert.rejects(() => authenticateRequest({ headers: { 'x-demo-user-id': 'm1' } }), { status: 401 })

    process.env.NODE_ENV = 'development'
    process.env.DB_ADAPTER = 'dynamodb'
    await assert.rejects(() => authenticateRequest({ headers: { 'x-demo-user-id': 'm1' } }), { status: 401 })
  } finally {
    if (previous.allow === undefined) delete process.env.ALLOW_DEMO_AUTH
    else process.env.ALLOW_DEMO_AUTH = previous.allow
    if (previous.environment === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previous.environment
    if (previous.adapter === undefined) delete process.env.DB_ADAPTER
    else process.env.DB_ADAPTER = previous.adapter
  }
})

test('verified JWT identity provisions a profile and isolates project data in the API', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'cloudwork-jwt-api-'))
  const previous = {
    allow: process.env.ALLOW_DEMO_AUTH,
    environment: process.env.NODE_ENV,
    adapter: process.env.DB_ADAPTER,
    database: process.env.DB_PATH,
    issuer: process.env.COGNITO_ISSUER,
    clientId: process.env.COGNITO_CLIENT_ID,
    jwksUrl: process.env.COGNITO_JWKS_URL,
  }
  const jwksServer = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ keys: [publicJwk] }))
  })
  await new Promise((resolve) => jwksServer.listen(0, '127.0.0.1', resolve))
  const address = jwksServer.address()
  process.env.ALLOW_DEMO_AUTH = 'false'
  process.env.NODE_ENV = 'test'
  process.env.DB_ADAPTER = 'json'
  process.env.DB_PATH = path.join(directory, 'db.json')
  process.env.COGNITO_ISSUER = issuer
  process.env.COGNITO_CLIENT_ID = clientId
  process.env.COGNITO_JWKS_URL = `http://127.0.0.1:${address.port}/.well-known/jwks.json`

  function apiRequest(urlPath, method, accessToken, body) {
    const url = new URL(urlPath, 'http://localhost')
    return handler({
      rawPath: url.pathname,
      rawQueryString: url.searchParams.toString(),
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { authorization: `Bearer ${accessToken}` },
      requestContext: { http: { method } },
    })
  }

  try {
    await resetDatabase()
    const ownerToken = await token({}, privateKey, 'owner-123')
    const outsiderToken = await token({}, privateKey, 'outsider-456')
    const created = await apiRequest('/projects', 'POST', ownerToken, {
      name: 'Private cloud project',
      description: 'JWT tenant boundary test',
      start: '2026-11-07',
      deadline: '2026-12-01',
      members: [],
    })
    assert.equal(created.statusCode, 201)
    const projectId = JSON.parse(created.body).data.id

    const ownerProjects = await apiRequest('/projects', 'GET', ownerToken)
    assert.deepEqual(JSON.parse(ownerProjects.body).data.map((project) => project.id), [projectId])
    const hiddenProject = await apiRequest(`/projects/${projectId}`, 'GET', outsiderToken)
    assert.equal(hiddenProject.statusCode, 403)
    const outsiderProjects = await apiRequest('/projects', 'GET', outsiderToken)
    assert.deepEqual(JSON.parse(outsiderProjects.body).data, [])

    const [header, payload, signature] = ownerToken.split('.')
    const tamperedSignature = `${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`
    const tampered = `${header}.${payload}.${tamperedSignature}`
    const rejected = await apiRequest('/projects', 'GET', tampered)
    assert.equal(rejected.statusCode, 401)
  } finally {
    await new Promise((resolve, reject) => jwksServer.close((error) => error ? reject(error) : resolve()))
    await rm(directory, { recursive: true, force: true })
    for (const [key, value] of Object.entries(previous)) {
      const envKey = { allow: 'ALLOW_DEMO_AUTH', environment: 'NODE_ENV', adapter: 'DB_ADAPTER', database: 'DB_PATH', issuer: 'COGNITO_ISSUER', clientId: 'COGNITO_CLIENT_ID', jwksUrl: 'COGNITO_JWKS_URL' }[key]
      if (value === undefined) delete process.env[envKey]
      else process.env[envKey] = value
    }
  }
})
