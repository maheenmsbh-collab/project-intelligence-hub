import { createServer } from 'node:http'
import { handler, ensureSeedData } from './handlers/api.js'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3001)

if (process.env.ALLOW_DEMO_AUTH === undefined) process.env.ALLOW_DEMO_AUTH = 'true'
await ensureSeedData()

const server = createServer(async (request, response) => {
  try {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString('utf8')
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)
    const result = await handler({
      rawPath: url.pathname,
      rawQueryString: url.searchParams.toString(),
      headers: request.headers,
      body,
      requestContext: {
        http: {
          method: request.method || 'GET',
        },
      },
    })
    response.writeHead(result.statusCode, result.headers)
    response.end(result.body || '')
  } catch (error) {
    console.error('Local HTTP server error:', error)
    response.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } }))
  }
})

server.listen(port, host, () => {
  console.log(`Cloudwork local API listening at http://${host}:${port}`)
  console.log('Demo identity header: X-Demo-User-Id: m1 (local development only)')
})

function stop(signal) {
  console.log(`Received ${signal}; closing local API server.`)
  server.close((error) => {
    if (error) {
      console.error('Unable to close local API server:', error)
      process.exitCode = 1
    }
  })
}

process.once('SIGINT', () => stop('SIGINT'))
process.once('SIGTERM', () => stop('SIGTERM'))
