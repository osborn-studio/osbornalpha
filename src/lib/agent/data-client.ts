import type {ToolCtx} from './tools';
export async function callApi({origin,cookie}: ToolCtx, path: string, init?: RequestInit): Promise<any> {
  try {
    const res = await fetch(`${origin}${path}`, {
      ...init,
      redirect: 'error',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(cookie ? {cookie} : {}) },
    });
    if (!res.ok) return { available: false, status: res.status, note: '暂无数据' };
    return await res.json();
  } catch (e) {
    return { available: false, note: '请求失败', error: String(e) };
  }
}
