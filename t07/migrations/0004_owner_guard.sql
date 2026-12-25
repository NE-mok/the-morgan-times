-- Never auto-assign legacy rows. A controlled NULL-to-owner migration is still possible.
CREATE TRIGGER plans_owner_required BEFORE INSERT ON plans
WHEN NEW.user_id IS NULL BEGIN SELECT RAISE(ABORT, 'plan owner required'); END;
CREATE TRIGGER plans_owner_immutable BEFORE UPDATE OF user_id ON plans
WHEN OLD.user_id IS NOT NULL AND NEW.user_id IS NOT OLD.user_id
BEGIN SELECT RAISE(ABORT, 'plan owner immutable'); END;
