export type LlmRegion = 'mainland' | 'other';

// The deployment edge must overwrite this header. Never infer location from locale or user input.
export function requestRegion(headers: Pick<Headers, 'get'>): LlmRegion {
  return headers.get('x-vercel-ip-country')?.trim().toUpperCase() === 'CN' ? 'mainland' : 'other';
}

export async function currentRegion(): Promise<LlmRegion> {
  try {
    const { headers } = await import('next/headers');
    return requestRegion(await headers());
  } catch {
    return 'other';
  }
}

export function platformProviders(region: LlmRegion): readonly string[] {
  return region === 'mainland' ? ['deepseek', 'doubao', 'minimax_cn'] : ['deepseek'];
}
