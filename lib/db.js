import { neon, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import * as schema from '@/drizzle/schema/index.js'

const VINEXT_ORIGINAL_FETCH = Symbol.for('vinext.fetchCache.originalFetch')

function databaseFetch(input, init) {
  const originalFetch = globalThis[VINEXT_ORIGINAL_FETCH]
  const fetchImpl = typeof originalFetch === 'function' ? originalFetch : globalThis.fetch
  return fetchImpl(input, init)
}

function createDb() {
  // Neon HTTP queries send Authorization and must not go through Vinext's
  // patched fetch. Those observations mark sitemap/skills renders dynamic and
  // prevent ISR from absorbing repeat public traffic before it reaches Neon.
  neonConfig.fetchFunction = databaseFetch
  const client = neon(process.env.DATABASE_URL)
  return drizzle(client, { schema })
}

let dbInstance = process.env.DATABASE_URL ? createDb() : null

function getDb() {
  if (!dbInstance) {
    dbInstance = createDb()
  }
  return dbInstance
}

export const db = dbInstance || new Proxy({}, {
  get(_target, prop) {
    const instance = getDb()
    const value = instance[prop]
    return typeof value === 'function' ? value.bind(instance) : value
  },
})
