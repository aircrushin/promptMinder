import { NextResponse } from 'next/server'
import { db } from '@/lib/db.js'
import { eq, gte, desc, sql, count as countFn } from 'drizzle-orm'
import { promptContributions } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { requireAdmin } from '@/lib/admin-auth.js'
import { handleApiError } from '@/lib/handle-api-error.js'

export async function GET(request) {
  try {
    requireAdmin(request)

    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    const dayExpr = sql`to_char(${promptContributions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`

    const [statusRows, dailyRows, pendingPreview] = await Promise.all([
      db
        .select({
          status: promptContributions.status,
          total: countFn(),
        })
        .from(promptContributions)
        .groupBy(promptContributions.status),
      db
        .select({
          date: dayExpr,
          total: countFn(),
        })
        .from(promptContributions)
        .where(gte(promptContributions.createdAt, sevenDaysAgo))
        .groupBy(dayExpr)
        .orderBy(dayExpr),
      db
        .select({
          id: promptContributions.id,
          title: promptContributions.title,
          roleCategory: promptContributions.roleCategory,
          createdAt: promptContributions.createdAt,
        })
        .from(promptContributions)
        .where(eq(promptContributions.status, 'pending'))
        .orderBy(desc(promptContributions.createdAt))
        .limit(5),
    ])

    const statusStats = { pending: 0, approved: 0, rejected: 0, total: 0 }
    for (const row of statusRows) {
      const n = Number(row.total) || 0
      statusStats[row.status] = (statusStats[row.status] || 0) + n
      statusStats.total += n
    }

    const dailyStats = {}
    for (const row of dailyRows) {
      if (row.date) {
        dailyStats[row.date] = Number(row.total) || 0
      }
    }

    return NextResponse.json({
      statusStats,
      dailyStats,
      pendingPreview: pendingPreview.map(toSnakeCase),
      lastUpdated: new Date().toISOString(),
    })
  } catch (error) {
    return handleApiError(error, 'Unable to load contribution stats')
  }
}
