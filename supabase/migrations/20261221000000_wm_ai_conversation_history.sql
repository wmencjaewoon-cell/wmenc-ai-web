begin;

-- Stop on name collisions. Re-running this migration on its own tables is safe.
do $$
declare
  relation regclass;
begin
  foreach relation in array array[
    to_regclass('public.wm_ai_conversations'),
    to_regclass('public.wm_ai_conversation_entries')
  ] loop
    if relation is not null and obj_description(relation, 'pg_class') is distinct from 'WM AI conversation history v1' then
      raise exception 'Review existing WM AI history relation % before proceeding', relation;
    end if;
  end loop;
end
$$;

create table if not exists public.wm_ai_conversations (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  mode text not null check (mode in ('chat', 'analysis')),
  title text not null,
  created_at_ms bigint not null check (created_at_ms >= 0),
  primary key (user_id, id)
);

comment on table public.wm_ai_conversations is 'WM AI conversation history v1';

create table if not exists public.wm_ai_conversation_entries (
  user_id uuid not null default auth.uid(),
  id uuid not null,
  conversation_id uuid not null,
  turn_id uuid not null,
  answer_id uuid,
  kind text not null,
  occurred_at_ms bigint not null check (occurred_at_ms >= 0),
  payload jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, conversation_id)
    references public.wm_ai_conversations (user_id, id) on delete cascade,
  check (jsonb_typeof(payload) = 'object'),
  check (
    (kind = 'question' and id = turn_id and answer_id is null
      and payload ?& array['text', 'request'] and jsonb_typeof(payload->'request') = 'object')
    or (kind = 'answer' and id <> turn_id and answer_id is null and payload ?& array['text', 'status']
      and coalesce(payload->>'status' in ('done', 'incomplete', 'failed', 'cancelled'), false))
    or (kind = 'nearby' and id <> turn_id and answer_id is not null and id <> answer_id
      and payload ? 'result')
  ),
  check (not jsonb_path_exists(payload, 'strict $.** ? (@.type() == "object").keyvalue()
    ? (@.key like_regex "^(authorization|api_?key|access_?token|refresh_?token|repair_?context_?token|clarification_?answer|question_?id|option_?id|session|jwt|diagnostics|service_?role_?key|home_?id|coordinates|coords)$" flag "i")'))
);

comment on table public.wm_ai_conversation_entries is 'WM AI conversation history v1';

create index if not exists wm_ai_conversation_entries_room_time_idx
  on public.wm_ai_conversation_entries (user_id, conversation_id, occurred_at_ms, id);

alter table public.wm_ai_conversations enable row level security;
alter table public.wm_ai_conversation_entries enable row level security;

revoke all on public.wm_ai_conversations, public.wm_ai_conversation_entries from public, anon, authenticated;
grant select, insert on public.wm_ai_conversations, public.wm_ai_conversation_entries to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['wm_ai_conversations', 'wm_ai_conversation_entries'] loop
    if not exists (select from pg_policies p
      where p.schemaname = 'public' and p.tablename = table_name and p.policyname = 'wm_ai_owner_select') then
      execute format('create policy wm_ai_owner_select on public.%I for select to authenticated using ((select auth.uid()) = user_id)', table_name);
    end if;
    if not exists (select from pg_policies p
      where p.schemaname = 'public' and p.tablename = table_name and p.policyname = 'wm_ai_owner_insert') then
      execute format('create policy wm_ai_owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', table_name);
    end if;
  end loop;
end
$$;

commit;
