import { PROVIDER_BASE_URLS, getStoredProviderKey, runPlaygroundCompletion } from '@/lib/playground-provider';
import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { requireUserId } from '@/lib/auth';
import { ApiError } from '@/lib/api-error';
import { db } from '@/lib/db.js';
import { getOpenAIClientConfig, validateExternalBaseURL } from '@/lib/openai-compat';

const DEFAULT_API_KEY = process.env.OPENAI_COMPAT_API_KEY || '';
const DEFAULT_BASE_URL = process.env.OPENAI_COMPAT_URL || 'https://api.openai.com/v1';
const badRequest = (error, status = 400) => NextResponse.json({ error }, { status });

async function streamCompletion({ isClaude, apiKey, baseURL, provider, model, systemPrompt, userPrompt, messages, temperature, maxTokens, topP, startTime, controller, send }) {
  try {
    let fullText = '';
    let finishReason = null;
    let usage = {};
    if (isClaude) {
      const anthropic = new Anthropic({ apiKey });
      const streamParams = { model, max_tokens: maxTokens, temperature, top_p: topP, messages: userPrompt ? [{ role: 'user', content: userPrompt }] : [] };
      if (systemPrompt) streamParams.system = systemPrompt;
      const stream = await anthropic.messages.stream(streamParams);
      let claudeUsage = null;
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          fullText += event.delta.text;
          send({ type: 'delta', content: event.delta.text });
        } else if (event.type === 'message_stop') finishReason = 'end_turn';
        else if (event.type === 'message_delta' && event.usage) claudeUsage = event.usage;
      }
      const finalMessage = await stream.finalMessage();
      if (finalMessage.usage) claudeUsage = finalMessage.usage;
      usage = { promptTokens: claudeUsage?.input_tokens || 0, completionTokens: claudeUsage?.output_tokens || 0, totalTokens: (claudeUsage?.input_tokens || 0) + (claudeUsage?.output_tokens || 0) };
      finishReason = finishReason || 'end_turn';
    } else {
      const openai = new OpenAI(getOpenAIClientConfig({ apiKey, baseURL, provider }));
      const completion = await openai.chat.completions.create({ model, messages, temperature, max_tokens: maxTokens, top_p: topP, stream: true });
      for await (const part of completion) {
        const delta = part.choices?.[0]?.delta?.content || '';
        if (delta) { fullText += delta; send({ type: 'delta', content: delta }); }
        finishReason = part.choices?.[0]?.finish_reason || finishReason;
      }
      const raw = completion.finalUsage || {};
      usage = { promptTokens: raw.prompt_tokens, completionTokens: raw.completion_tokens, totalTokens: raw.total_tokens };
    }
    send({ type: 'final', output: fullText, usage, model, duration: Date.now() - startTime, finishReason });
  } catch (error) {
    console.error(`${isClaude ? 'Claude' : 'OpenAI'} stream error:`, error);
    send({ type: 'error', error: error.message || 'An unexpected error occurred' });
  } finally {
    controller.close();
  }
}

export async function POST(request) {
  const startTime = Date.now();
  try {
    const userId = await requireUserId(request);
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return badRequest('Invalid request body');
    const { prompt, systemPrompt, userPrompt, settings = {}, stream = false } = body;

    for (const [name, value] of Object.entries({ prompt, systemPrompt, userPrompt })) {
      if (value !== undefined && value !== null && typeof value !== 'string') return badRequest(`${name} must be a string`);
      if (typeof value === 'string' && value.length > 200000) return badRequest(`${name} is too long`, 413);
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return badRequest('settings must be an object');
    if (typeof stream !== 'boolean') return badRequest('stream must be a boolean');
    if (!prompt && !systemPrompt && !userPrompt) return badRequest('Prompt is required');

    const { apiKey, baseURL, model = 'gpt-3.5-turbo', temperature = 0.7, maxTokens = 2000, topP = 0.7, provider = 'openai', useStoredKey = false } = settings;
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) return badRequest('temperature must be between 0 and 2');
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 32768) return badRequest('maxTokens must be between 1 and 32768');
    if (!Number.isFinite(topP) || topP < 0 || topP > 1) return badRequest('topP must be between 0 and 1');

    const normalizedProvider = (provider || 'openai').toLowerCase();
    const suppliedApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    const canonicalBaseURL = PROVIDER_BASE_URLS[normalizedProvider];
    let finalApiKey = suppliedApiKey || DEFAULT_API_KEY;
    let resolvedBaseURL = baseURL || canonicalBaseURL || DEFAULT_BASE_URL;

    if (useStoredKey) {
      if (!canonicalBaseURL || normalizedProvider === 'custom') return badRequest('Stored credentials are only supported for known providers.');
      const storedKey = await getStoredProviderKey(db, userId, normalizedProvider);
      if (!storedKey) return badRequest(`No saved API key found for ${normalizedProvider}.`);
      finalApiKey = storedKey;
      resolvedBaseURL = canonicalBaseURL;
    } else if (!suppliedApiKey) {
      if (normalizedProvider === 'martllm') return badRequest('MartLLM requires your own API key.');
      if (normalizedProvider === 'hopscotch') return badRequest('Hopscotch requires your own API key.');
      let requested;
      try { requested = validateExternalBaseURL(resolvedBaseURL); } catch (e) { return badRequest(e.message); }
      if (requested !== validateExternalBaseURL(canonicalBaseURL || DEFAULT_BASE_URL)) return badRequest('A custom endpoint requires your own API key.');
      resolvedBaseURL = requested;
    } else {
      try { resolvedBaseURL = validateExternalBaseURL(resolvedBaseURL); } catch (e) { return badRequest(e.message); }
    }
    if (!finalApiKey) return badRequest('API Key is required. Please provide an API key in settings.');

    const isClaude = normalizedProvider === 'claude';
    const messages = [];
    const userMessage = isClaude && prompt && !systemPrompt && !userPrompt ? prompt : userPrompt;
    if (!isClaude) {
      if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
      if (userPrompt) messages.push({ role: 'user', content: userPrompt });
      if (prompt && !systemPrompt && !userPrompt) messages.push({ role: 'user', content: prompt });
    }

    if (stream) {
      const encoder = new TextEncoder();
      const streamBody = new ReadableStream({
        async start(controller) {
          const send = (payload) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          await streamCompletion({ isClaude, apiKey: finalApiKey, baseURL: resolvedBaseURL || DEFAULT_BASE_URL, provider: normalizedProvider, model, systemPrompt, userPrompt: userMessage, messages, temperature, maxTokens, topP, startTime, controller, send });
        },
      });
      return new Response(streamBody, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
    }

    return NextResponse.json(await runPlaygroundCompletion({
      apiKey: finalApiKey, baseURL: resolvedBaseURL || DEFAULT_BASE_URL, provider: normalizedProvider, model,
      systemPrompt, userPrompt: userMessage || (prompt && !systemPrompt ? prompt : ''), temperature, maxTokens, topP,
    }));
  } catch (error) {
    console.error('Playground run error:', error);
    if (error instanceof ApiError) return badRequest(error.message, error.status || 500);
    if (error.status === 401) return badRequest('Invalid API key. Please check your API key and try again.', 401);
    if (error.status === 429) return badRequest('Rate limit exceeded. Please wait a moment and try again.', 429);
    if (error.status === 404) return badRequest('Model not found. Please check the model name and try again.', 404);
    if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') return badRequest('Could not connect to the API endpoint. Please check the URL.', 502);
    return badRequest(error.message || 'An unexpected error occurred', 500);
  }
}
