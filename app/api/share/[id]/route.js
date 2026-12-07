import { NextResponse } from 'next/server'
import { getSharedPrompt } from '@/lib/shared-prompt.js'

export async function GET(request, { params }) {
  try {
    const { id } = await params
    const prompt = await getSharedPrompt(id)

    if (!prompt) {
      return NextResponse.json(
        { error: 'Prompt not found or not public' },
        {
          status: 404,
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
          },
        }
      )
    }

    return NextResponse.json(prompt, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.error('Error fetching shared prompt:', error)
    return NextResponse.json({ error: 'Unable to load shared prompt' }, { status: 500 })
  }
}
