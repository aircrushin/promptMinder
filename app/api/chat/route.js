import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { getOpenAIClientConfig, validateExternalBaseURL } from '@/lib/openai-compat';
import { requireUserId } from '@/lib/auth';
import { ApiError } from '@/lib/api-error';

const DEFAULT_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4';

export async function POST(request) {
  try {
    await requireUserId(request);
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Invalid request body');
    const { messages, apiKey, model = 'glm-4v-flash', systemPrompt, temperature = 0.7, max_tokens = 2000, top_p = 0.7, baseURL = DEFAULT_BASE_URL } = body;

    const suppliedApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    const finalApiKey = suppliedApiKey || process.env.ZHIPUAI_API_KEY || process.env.ZHIPU_API_KEY || '';
    if (!finalApiKey) throw new Error('未提供 API Key');

    let normalizedBaseURL;
    try { normalizedBaseURL = validateExternalBaseURL(baseURL); } catch (e) { throw new ApiError(400, e.message); }
    if (!suppliedApiKey && normalizedBaseURL !== validateExternalBaseURL(DEFAULT_BASE_URL)) throw new ApiError(400, 'A custom endpoint requires your own API key');
    if (!Array.isArray(messages)) throw new ApiError(400, 'messages must be an array');

    const openai = new OpenAI(getOpenAIClientConfig({ apiKey: finalApiKey, baseURL: normalizedBaseURL }));
    const completion = await openai.chat.completions.create({
      model, messages: [{ role: 'system', content: systemPrompt }, ...messages].filter((m) => m.content),
      temperature, max_tokens, top_p, stream: true,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of completion) controller.enqueue(encoder.encode(chunk.choices[0]?.delta?.content || ''));
          controller.close();
        } catch (error) {
          console.error('流处理错误:', error);
          controller.error(error);
        }
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Transfer-Encoding': 'chunked' } });
  } catch (error) {
    if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status || 500 });
    return NextResponse.json({ error: error.message || '处理请求时发生错误' }, { status: 500 });
  }
}
