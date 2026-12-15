// Resolves the effective LLM configuration for the current request.
//
// Resolution order:
//   1. Per-user settings persisted in `llm_settings` (if a user is signed in
//      and has saved a provider + encrypted API key).
//   2. Process-level environment variables (LLM_PROVIDER / LLM_MODEL plus the
//      provider-specific *_API_KEY).
//   3. null — caller must handle "no LLM configured" gracefully.
//
// LLM_BASE_URL overrides only the platform endpoint when LLM_PROVIDER is pinned.
// Invalid overrides disable the platform LLM without falling back to the official endpoint.
// Saved user keys always use the registry endpoint and never consult this override.
//
// Provider ids: `provider` on the result is the registry id (doubao, kimi_cn, ...). Rows saved
// under the legacy Alpha ids (ark, kimi, minimax) and LLM_PROVIDER values using them resolve
// through the catalog aliases; the stored id is also what selects a legacy chat path (MiniMax).

import { platformBaseUrl, platformBaseUrlErrorMessage } from './platform-base-url';
import { getProvider, llmConfigFor, resolveProviderId } from './providers';
import { decrypt } from './crypto';
import { currentRegion, platformProviders, type LlmRegion } from './region';
import { getUserLlm, type UserLlm } from './settings-store';
import type { LlmConfig } from './openai-compat';

export interface ResolvedLlm extends LlmConfig {
  /** Registry provider id. */
  provider: string;
  protocol: 'openai' | 'anthropic';
  // 'user' = the caller's own API key (BYO) — billing must never quota-gate
  // or count these calls against the platform's free/pro limits.
  // 'env' = the platform's shared key — subject to quota.
  source: 'user' | 'env';
  allowPlatformFallback?: boolean;
  baseUrlOverride?: { host: string; insecure: boolean };
}

// Environment variable per registry id. Names are unchanged from before the registry.
const ENV_KEY: Record<string, string> = {
  doubao: 'ARK_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  minimax_cn: 'MINIMAX_API_KEY',
};

/**
 * Resolve only the authenticated user's own key. User-triggered features that
 * are outside the platform metering matrix must use this boundary so they can
 * never silently spend the shared environment credential.
 */
export async function resolveUserLlm(): Promise<ResolvedLlm | null> {
  const row = await getUserLlm();
  return row ? resolveSaved(row) : null;
}

function resolveSaved(row: UserLlm): ResolvedLlm | null {
  const def = getProvider(row.provider);
  if (!def) return null;
  const model = row.model || def.platformDefaultModel || def.suggestedModel;
  if (!model) return null;
  try {
    const apiKey = decrypt(row.apiKeyCipher);
    if (!apiKey) return null;
    return {
      provider: def.id,
      ...llmConfigFor(def, { model, apiKey, storedProviderId: row.provider }),
      protocol: def.protocol,
      source: 'user',
      allowPlatformFallback: row.allowPlatformFallback === true,
    };
  } catch {
    return null;
  }
}

export async function resolveLlm(region?: LlmRegion): Promise<ResolvedLlm | null> {
  const row = await getUserLlm();
  if (row) return resolveSaved(row);
  return resolvePlatformLlm(region ?? await currentRegion());
}

export function resolvePlatformLlm(region: LlmRegion = 'other'): ResolvedLlm | null {
  const allowed = platformProviders(region);
  const pin = process.env.LLM_PROVIDER?.trim().toLowerCase();
  const id = pin ? resolveProviderId(pin) : null;
  const rejected = Boolean(pin && (!id || !allowed.includes(id)));
  if (rejected) console.warn('[llm] Ignoring LLM_PROVIDER outside the regional platform list');
  // A rejected pin's endpoint and model must never receive a different provider's key.
  const explicitProvider = rejected ? undefined : pin;
  const override = rejected ? { kind: 'unset' as const } : platformBaseUrl();
  if (override.kind === 'invalid') {
    console.error(`[llm] LLM_BASE_URL rejected (${override.reason}): ${platformBaseUrlErrorMessage(override.reason)}. Platform LLM is disabled until it is fixed.`);
    return null;
  }
  const selectedProvider = (explicitProvider && id) || allowed.find((provider) => {
    const keyName = ENV_KEY[provider];
    return typeof process.env[keyName] === 'string' && process.env[keyName]!.trim().length > 0;
  });
  if (!selectedProvider) return null;

  const def = getProvider(selectedProvider);
  const keyName = def ? ENV_KEY[def.id] : undefined;
  const key = keyName ? process.env[keyName] : undefined;
  if (def && key?.trim()) {
    const model = (!rejected && process.env.LLM_MODEL) || def.platformDefaultModel;
    if (!model) return null;
    return {
      provider: def.id,
      // Env configurations predate the registry: an unpinned or legacy-pinned provider keeps the
      // legacy chat path (MiniMax); only an explicit registry id opts into the registry path.
      ...llmConfigFor(def, { model, apiKey: key, storedProviderId: explicitProvider || def.legacyId || def.id }),
      protocol: def.protocol,
      source: 'env',
      ...(override.kind === 'ok' ? {
        baseUrl: override.baseUrl,
        baseUrlOverride: { host: override.host, insecure: override.insecure },
      } : {}),
    };
  }

  // Nothing configured.
  return null;
}
