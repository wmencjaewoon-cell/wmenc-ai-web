-- Read-only. Run against the Market Supabase project before applying the migration.
-- Inspect every matching relation's purpose, columns, and policies. This returns
-- schema metadata only.
select n.nspname as schema_name, c.relname as relation_name, c.relkind as relation_kind,
       c.relrowsecurity as rls_enabled, obj_description(c.oid, 'pg_class') as description,
       array(select a.attname::text from pg_attribute a
             where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
             order by a.attnum) as columns
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname not in ('pg_catalog', 'information_schema')
  and n.nspname not like 'pg_toast%'
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and (c.relname ~* 'wm.?ai|chat|thread|convers|memor|message'
       or coalesce(obj_description(c.oid, 'pg_class'), '') ~* 'wm ai|conversation|memory')
order by n.nspname, c.relname;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where tablename ~* 'wm.?ai|chat|thread|convers|memor|message'
order by schemaname, tablename, policyname;

select n.nspname as schema_name, p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname ~* 'wm.?ai|memory_context'
order by p.proname, arguments;
