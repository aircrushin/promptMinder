const SNAKE_KEY_CACHE = new Map()
const MAX_KEY_CACHE_SIZE = 2048

function camelToSnake(str) {
  const cached = SNAKE_KEY_CACHE.get(str)
  if (cached !== undefined) return cached

  let hasUpper = false
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i)
    if (code >= 65 && code <= 90) {
      hasUpper = true
      break
    }
  }

  const converted = hasUpper
    ? str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
    : str

  if (SNAKE_KEY_CACHE.size < MAX_KEY_CACHE_SIZE) {
    SNAKE_KEY_CACHE.set(str, converted)
  }
  return converted
}

export function toSnakeCase(obj) {
  if (obj === null || obj === undefined) return obj
  if (typeof obj !== 'object') return obj
  if (obj instanceof Date) return obj
  if (Array.isArray(obj)) {
    const len = obj.length
    const mapped = new Array(len)
    for (let i = 0; i < len; i += 1) {
      mapped[i] = toSnakeCase(obj[i])
    }
    return mapped
  }

  const result = {}
  const keys = Object.keys(obj)
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]
    const value = obj[key]
    const snakeKey = camelToSnake(key)
    result[snakeKey] = value !== null && typeof value === 'object' && !(value instanceof Date)
      ? toSnakeCase(value)
      : value
  }
  return result
}
