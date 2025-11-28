create table if not exists class_action_personas (
  id uuid primary key default gen_random_uuid(),
  class_action_id uuid not null references class_actions(id) on delete cascade,
  summary text not null,
  persona jsonb not null,
  created_at timestamptz default now(),
  unique (class_action_id)
);

create index if not exists class_action_personas_action_idx
  on class_action_personas (class_action_id);
