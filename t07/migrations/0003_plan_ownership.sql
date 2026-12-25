-- Stage ownership only: legacy plan rows remain NULL until controlled owner migration.
ALTER TABLE plans ADD COLUMN user_id TEXT REFERENCES "user"(id) ON DELETE RESTRICT;
CREATE INDEX idx_plans_user_id ON plans(user_id);
