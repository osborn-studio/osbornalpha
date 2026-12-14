// Shared login for the Feishu simulation account: a secret link signs the
// visitor's browser into that one account, so the PM and analysts in the group
// can open the formal site without a password. The account's password is never
// stored or used: the service role mints a one-time magic-link token and the
// caller's own client redeems it.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getFeishuAccountConfig } from '@/lib/feishu/integration-auth';

const tokenFormat = /^[A-Za-z0-9_-]{40,256}$/;
const instantFormat = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
const maxLifetimeMs = 30 * 24 * 60 * 60 * 1000;

/** The configured link secret and target account, or null while the feature is off. */
export function sharedLoginConfig(now = new Date()): { token: string; ownerId: string } | null {
  const token = process.env.FEISHU_SHARED_LOGIN_TOKEN ?? '';
  const account = getFeishuAccountConfig();
  if (!tokenFormat.test(token) || !account) return null;
  const expiry = process.env.FEISHU_SHARED_LOGIN_EXPIRES_AT ?? '';
  const date = instantFormat.exec(expiry)?.[1];
  const remaining = Date.parse(expiry) - now.getTime();
  if (!date || !(remaining > 0 && remaining <= maxLifetimeMs)) return null;
  // Reject invalid calendar dates that Date.parse normalizes into the next month.
  if (new Date(date).toISOString().slice(0, 10) !== date) return null;
  return { token, ownerId: account.ownerId };
}

export function matchesSharedLoginToken(supplied: string, expected: string): boolean {
  if (!tokenFormat.test(supplied)) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(supplied), digest(expected));
}

/** Only ordinary accounts may receive a new shared login session. */
export async function sharedLoginTargetAllowed(admin: Pick<SupabaseClient, 'from'>, ownerId: string): Promise<boolean> {
  let code = 'target_role_unavailable';
  try {
    const { data, error } = await admin.from('profiles').select('role').eq('id', ownerId).maybeSingle();
    if (!error && data) {
      if (data.role === 'user') return true;
      code = 'target_role_not_allowed';
    }
  } catch {
    // A rejected lookup is also unavailable.
  }
  console.warn('shared login refused', { code });
  return false;
}

type AuthClient = Pick<SupabaseClient, 'auth'>;

/** Redeem a fresh one-time token for the owner on `client`; returns the signed-in user id. */
export async function signInAsOwner(admin: AuthClient, client: AuthClient, ownerId: string): Promise<string> {
  const { data: found, error: findError } = await admin.auth.admin.getUserById(ownerId);
  const email = found?.user?.email;
  if (findError || !email) throw new Error('shared_login_account_unavailable');
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) throw new Error('shared_login_link_failed');
  const { data: session, error: verifyError } = await client.auth.verifyOtp({ type: 'email', token_hash: tokenHash });
  const userId = session?.user?.id?.toLowerCase();
  if (verifyError || userId !== ownerId) throw new Error('shared_login_verify_failed');
  return userId;
}
