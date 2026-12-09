import { drizzle } from 'drizzle-orm/neon-http'
import * as schema from '@/drizzle/schema/index.js'

let dbInstance = process.env.DATABASE_URL
  ? drizzle(process.env.DATABASE_URL, { schema })
  : null

function getDb() {
  if (!dbInstance) {
    dbInstance = drizzle(process.env.DATABASE_URL, { schema })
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
