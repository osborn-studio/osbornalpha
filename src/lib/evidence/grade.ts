// Publisher → source.publisher, address → source.url, in-file locator → source.locator.
// Availability → times.available_at, retrieval → times.ingested_at, archive hash → source.evidence_sha256.
// Computation → transform.code_version, transform.mapping_version or transform.method_version.
import type {SourceDrawerPayload} from './drawer';

export type EvidenceGrade='value'|'file'|'incomplete';
const present=(value:string|null)=>Boolean(value?.trim());

export function gradeOf({source,times,transform}:Pick<SourceDrawerPayload,'source'|'times'|'transform'>):EvidenceGrade{
 const required=[source.publisher,source.url,times.available_at,times.ingested_at,source.evidence_sha256];
 const versions=[transform.code_version,transform.mapping_version,transform.method_version];
 if(!required.every(present)||!versions.some(present))return 'incomplete';
 return present(source.locator)?'value':'file';
}
