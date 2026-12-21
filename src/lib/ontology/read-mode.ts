export function entityMasterReadMode(): 'legacy' | 'ontology' {
  return process.env.ENTITY_MASTER_READ === 'ontology' ? 'ontology' : 'legacy';
}

export function issuerSecuritiesRelation() {
  return entityMasterReadMode() === 'ontology' ? 'entity_master_securities' : 'issuer_securities';
}
