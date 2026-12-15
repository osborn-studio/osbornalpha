type ClaimsReader = {
  getClaims(): Promise<{data: {claims: {sub?: string; aal?: string}} | null; error: unknown}>;
};
type Viewer = {id: string; factors?: {status: string; factor_type: string}[]};

// Use fresh factors from getUser (removal takes effect immediately), and
// signed claims from the same subject. Never authorize from cookie user data.
export async function mfaError(auth: ClaimsReader, user: Viewer) {
  if (!user.factors?.some(f => f.status === 'verified' && f.factor_type === 'totp')) {
    return 'mfa_enrollment_required';
  }
  try {
    const {data, error} = await auth.getClaims();
    if (!error && data?.claims.sub === user.id && data.claims.aal === 'aal2') return null;
  } catch {
    // Verification unavailable. Keep all privileged paths closed.
  }
  return 'mfa_verification_required';
}
