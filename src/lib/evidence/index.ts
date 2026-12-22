import type {ViewerLevel} from '@/lib/sources/audience';
import {supabaseTableClient} from '@/lib/db/table-client';
import {evidenceAllowed} from './audience';
// Topic spec §4.1 resolver composition.
import {getAdminSupabase} from '@/lib/supabase/admin';
import {createResolver} from './resolve';
import {productionSources} from './production-sources';
import {memorySources,type MemorySourcesInput} from './memory-sources';
import type {EvidenceSources} from './sources';
import {macroResolver} from './resolvers/macro';
import {industryResolver} from './resolvers/industry';
import {factResolver} from './resolvers/fact';
import {citationResolver} from './resolvers/citation';
import {judgmentResolver} from './resolvers/judgment';
import {brokerResolver} from './resolvers/broker';
const resolver=(s:EvidenceSources,allowed?:Parameters<typeof createResolver>[1])=>createResolver([macroResolver(s),industryResolver(s),factResolver(s),citationResolver(s),judgmentResolver(s),brokerResolver()],allowed);
export function productionResolver(viewer:ViewerLevel='signed_in'){
 const admin=getAdminSupabase(),tables=supabaseTableClient(admin);
 return resolver(productionSources({admin}),(ref,audience)=>evidenceAllowed(tables,ref,audience==='admin'?'admin':viewer));
}
export const memoryResolver=(seed:MemorySourcesInput)=>resolver(memorySources(seed));
