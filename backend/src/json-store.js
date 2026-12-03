import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data')
const initialState = {
  users: [],
  projects: [],
  tasks: [],
  attachments: [],
  workspaces: [],
  bookings: [],
  notes: [],
}

let writeQueue = Promise.resolve()

function getFilePaths() {
  const file = process.env.DB_PATH || path.join(defaultDirectory, 'db.json')
  return { file, directory: path.dirname(file) }
}

export async function readState() {
  const { file } = getFilePaths()
  try {
    const raw = await readFile(file, 'utf8')
    return { ...initialState, ...JSON.parse(raw) }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return structuredClone(initialState)
  }
}

export async function writeState(state) {
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const { file, directory } = getFilePaths()
    await mkdir(directory, { recursive: true })
    const temporaryFile = `${file}.${process.pid}.tmp`
    await writeFile(temporaryFile, JSON.stringify(state, null, 2), 'utf8')
    await rename(temporaryFile, file)
  })
  return writeQueue
}

export async function updateState(mutator) {
  const operation = writeQueue.catch(() => undefined).then(async () => {
    const state = await readState()
    const result = await mutator(state)
    const { file, directory } = getFilePaths()
    await mkdir(directory, { recursive: true })
    const temporaryFile = `${file}.${process.pid}.tmp`
    await writeFile(temporaryFile, JSON.stringify(state, null, 2), 'utf8')
    await rename(temporaryFile, file)
    return result
  })
  writeQueue = operation.then(() => undefined, () => undefined)
  return operation
}

export function newId(prefix) {
  return `${prefix}_${randomUUID()}`
}

export function now() {
  return new Date().toISOString()
}
