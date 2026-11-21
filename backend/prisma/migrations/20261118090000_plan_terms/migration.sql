-- Plan terms & conditions, per language ({"en": [...], "ta": [...]}). Part of the
-- version, so it is frozen with the published terms (immutability trigger covers
-- every column) and copied into each subscription's terms snapshot.
ALTER TABLE plan_versions ADD COLUMN terms_and_conditions JSONB NOT NULL DEFAULT '{"en": [], "ta": []}'::jsonb;
