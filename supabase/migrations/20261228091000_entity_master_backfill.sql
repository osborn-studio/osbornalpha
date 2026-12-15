-- B1/B2: run after the schema transaction releases its legacy table locks.
select public.entity_master_backfill();
