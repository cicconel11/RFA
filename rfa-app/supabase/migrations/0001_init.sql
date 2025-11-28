-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";
create extension if not exists vector;

-- Class actions you support
create table if not exists class_actions (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  short_summary text not null,
  created_at timestamptz default now()
);

-- Chunks of case documents for RAG
create table if not exists class_action_docs (
  id uuid primary key default gen_random_uuid(),
  class_action_id uuid references class_actions(id) on delete cascade,
  chunk_index int not null,
  content text not null,
  embedding vector(1536),
  created_at timestamptz default now()
);

-- Leads produced for a given case
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  class_action_id uuid references class_actions(id) on delete cascade,
  apollo_company_id text,
  apollo_person_id text,
  company_name text not null,
  company_domain text,
  contact_name text not null,
  contact_title text,
  contact_email text,
  contact_linkedin text,
  justification text not null,
  raw_apollo_payload jsonb,
  created_at timestamptz default now()
);

create index if not exists class_action_docs_embedding_idx on class_action_docs using ivfflat (embedding vector_cosine_ops);
create index if not exists leads_class_action_idx on leads (class_action_id);

-- Helper to match documents for RAG
create or replace function match_class_action_docs(
  query_embedding vector(1536),
  match_count int,
  target_class_action_id uuid
) returns table(id uuid, content text, chunk_index int, similarity float)
language sql
stable
as $$
  select id, content, chunk_index, 1 - (embedding <-> query_embedding) as similarity
  from class_action_docs
  where class_action_id = target_class_action_id
    and embedding is not null
  order by embedding <-> query_embedding
  limit match_count;
$$;

-- Seed class actions and lightweight doc chunks
with visa as (
  insert into class_actions (slug, name, short_summary)
  values (
    'visa-mastercard-interchange',
    'Visa/Mastercard Interchange Fee Litigation',
    'Merchants allege Visa and Mastercard fixed interchange fees and imposed rules that inflated card acceptance costs. Businesses that accepted Visa or Mastercard transactions over the last decade may be eligible for refund claims tied to elevated swipe fees.'
  )
  on conflict (slug) do update
    set name = excluded.name,
        short_summary = excluded.short_summary
  returning id
),
google_play as (
  insert into class_actions (slug, name, short_summary)
  values (
    'google-play-antitrust',
    'Google Play Store Antitrust Settlement',
    'App developers challenge Google''s Play Store policies and fees, alleging overcharges tied to distribution and billing rules. Developers that distributed paid apps or in-app purchases through Google Play during the claim period may qualify for restitution.'
  )
  on conflict (slug) do update
    set name = excluded.name,
        short_summary = excluded.short_summary
  returning id
),
overdraft as (
  insert into class_actions (slug, name, short_summary)
  values (
    'bank-overdraft-fees',
    'Bank Overdraft Fee Class Actions',
    'Consumers and small businesses allege that certain banks assessed improper overdraft or NSF fees through high-to-low posting and repeated presentment practices. Account holders who paid multiple fees in close succession could be entitled to reimbursements.'
  )
  on conflict (slug) do update
    set name = excluded.name,
        short_summary = excluded.short_summary
  returning id
)
insert into class_action_docs (class_action_id, chunk_index, content)
select id, chunk_index, content
from (
  select visa.id as id, 0 as chunk_index,
    'U.S. merchants say Visa and Mastercard conspired with issuing banks to maintain high interchange (swipe) fees and restrictive rules like honor-all-cards, routing limits, and anti-steering provisions. Companies that regularly accept credit and debit cards—especially high-volume retail, ecommerce, hospitality, fuel, and grocery businesses—likely absorbed inflated processing costs between 2004–present and may be owed reimbursement from settlement funds.' as content
  from visa
  union all
  select google_play.id, 0,
    'Mobile developers argue Google''s Play Store billing and distribution policies created supra-competitive commissions (often 30%) and restricted alternative billing. Eligible targets include app publishers with paid apps, subscriptions, or in-app purchases distributed via Google Play during the claim window, particularly those with material U.S. consumer spend.' as content
  union all
  select overdraft.id, 0,
    'Litigation challenges banks that reordered transactions from high-to-low or repeatedly charged NSF/overdraft fees on the same item. Small businesses and consumers with checking accounts at the defendant banks who saw clusters of overdraft or NSF fees in a single day or on re-presented items may recoup a portion of those charges.' as content
) as seed_chunks;
