-- Ensure expected columns/types for class_action_personas based on latest app code
alter table class_action_personas
  alter column persona_json set not null,
  alter column summary set not null;

-- Ensure updated_at defaults to now for new rows
alter table class_action_personas
  alter column updated_at set default now();
