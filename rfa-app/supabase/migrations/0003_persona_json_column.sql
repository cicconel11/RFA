do $$
begin
  -- Rename persona -> persona_json if the old column exists and new one does not
  if exists (
    select 1
    from information_schema.columns
    where table_name = 'class_action_personas'
      and column_name = 'persona'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_name = 'class_action_personas'
      and column_name = 'persona_json'
  ) then
    alter table class_action_personas rename column persona to persona_json;
  end if;

  -- Add persona_json column if still missing
  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'class_action_personas'
      and column_name = 'persona_json'
  ) then
    alter table class_action_personas add column persona_json jsonb not null default '{}'::jsonb;
  end if;

  -- Add updated_at column if missing
  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'class_action_personas'
      and column_name = 'updated_at'
  ) then
    alter table class_action_personas add column updated_at timestamptz default now();
  end if;

  -- Ensure unique constraint on class_action_id
  if not exists (
    select 1
    from pg_indexes
    where tablename = 'class_action_personas'
      and indexname = 'class_action_personas_class_action_id_key'
  ) then
    alter table class_action_personas
      add constraint class_action_personas_class_action_id_key unique (class_action_id);
  end if;
end $$;
