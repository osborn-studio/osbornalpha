// Legacy callers share the request resolver. Never retry with a second env router.
import { isDeepSeekConfigured } from './deepseek';
import { calculateCostUsd, type NormalizedUsage } from '@/lib/billing/llm-pricing';
import type { ResolvedLlm } from '@/lib/llm/resolve';

export type LLMProvider = 'deepseek' | 'none';

// Synchronous availability probe for jobs without a request country.
export function getActiveProvider(): LLMProvider {
  return isDeepSeekConfigured() ? 'deepseek' : 'none';
}

export function isLLMConfigured(): boolean {
  return getActiveProvider() !== 'none';
}

export interface UnifiedChatOpts {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  max_tokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Hint the model to return strict JSON (uses response_format on DeepSeek). */
  responseJson?: boolean;
}

export interface UnifiedChatResp {
  /** Legacy env providers, or any user-configured provider id (ark/kimi/openai/…). */
  provider: LLMProvider | string;
  model: string;
  content: string;
  usage: { input_tokens: number; output_tokens: number };
  est_cost_usd: number;
}

export interface ResolvedChatResp {
  content: string;
  usage: NormalizedUsage;
}

/**
 * Calls one already-resolved provider without silently switching credentials.
 * Billing-sensitive routes use this after deciding whether the resolved key is
 * BYO or platform-owned.
 */
export async function chatResolved(
  resolved: ResolvedLlm,
  opts: UnifiedChatOpts,
): Promise<ResolvedChatResp> {
  const cfg = {
    baseUrl: resolved.baseUrl,
    apiKey: resolved.apiKey,
    model: resolved.model,
    chatPath: resolved.chatPath,
    authHeader: resolved.authHeader,
    authPrefix: resolved.authPrefix,
  };
  if (resolved.protocol === 'anthropic') {
    const { anthropicChat: compatChat } = await import('@/lib/llm/anthropic-compat');
    return compatChat(cfg, {
      system: opts.system,
      messages: opts.messages,
      max_tokens: opts.max_tokens,
      timeoutMs: opts.timeoutMs,
    });
  }

  const { chat: compatChat } = await import('@/lib/llm/openai-compat');
  return compatChat(cfg, {
    system: opts.system,
    messages: opts.messages,
    max_tokens: opts.max_tokens,
    temperature: opts.temperature,
    timeoutMs: opts.timeoutMs,
    responseJson: opts.responseJson,
  });
}

function estimateCost(provider: string, model: string, usage: NormalizedUsage): number {
  try {
    return Number(calculateCostUsd(provider, model, usage).toFixed(5));
  } catch {
    return 0;
  }
}

export async function chat(opts: UnifiedChatOpts): Promise<UnifiedChatResp> {
  const { resolveLlm } = await import('@/lib/llm/resolve');
  const resolved = await resolveLlm();
  if (!resolved) throw new Error('No LLM provider configured');
  const r = await chatResolved(resolved, opts);
  const usage = { input_tokens: r.usage.inputTokens, output_tokens: r.usage.outputTokens };
  return {
    provider: resolved.provider,
    model: resolved.model,
    content: r.content,
    usage,
    est_cost_usd: estimateCost(resolved.provider, resolved.model, r.usage),
  };
}

/**
 * Tolerant JSON extraction from any LLM response.
 * Tries direct parse → first {...} block → strip code fences.
 */
export function extractJson(text: string): any {
  try { return JSON.parse(text); } catch {}
  const match = text.match(/\{[\s\S]*\}/);
  if (match) { try { return JSON.parse(match[0]); } catch {} }
  const cleaned = text.replace(/```(?:json)?\s*([\s\S]*?)```/g, '$1').trim();
  try { return JSON.parse(cleaned); } catch {}
  return null;
}
