-- T07-C134: atomic removal of diary rows before deleting a user.
-- Applying this migration only creates a trigger; it does not delete existing data.
CREATE TRIGGER user_diary_delete BEFORE DELETE ON "user"
BEGIN
  DELETE FROM completions WHERE todo_id IN (SELECT t.id FROM todos t JOIN plans p ON p.id=t.plan_id WHERE p.user_id=OLD.id);
  DELETE FROM executions WHERE todo_id IN (SELECT t.id FROM todos t JOIN plans p ON p.id=t.plan_id WHERE p.user_id=OLD.id);
  DELETE FROM todos WHERE plan_id IN (SELECT id FROM plans WHERE user_id=OLD.id);
  DELETE FROM plan_versions WHERE plan_id IN (SELECT id FROM plans WHERE user_id=OLD.id);
  UPDATE plans SET source_review_id=NULL, carried_improvement=NULL WHERE user_id=OLD.id AND source_review_id IS NOT NULL;
  DELETE FROM reviews WHERE plan_id IN (SELECT id FROM plans WHERE user_id=OLD.id);
  DELETE FROM plans WHERE user_id=OLD.id;
END;
