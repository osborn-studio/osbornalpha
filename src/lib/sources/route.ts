import { guardSource, viewerLevel } from './audience';
import type { DataDomain, SourceId } from './catalog';

export function privateResponse<T extends Response>(response: T): T {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function sourceRestricted() {
  return privateResponse(Response.json({ error: 'source_restricted' }, { status: 403 }));
}

export function singleSourceRoute<Args extends unknown[]>(
  source: SourceId, domain: DataDomain | undefined, handler: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args) => {
    const denied = guardSource(source, domain, await viewerLevel());
    return privateResponse(denied ?? await handler(...args));
  };
}
