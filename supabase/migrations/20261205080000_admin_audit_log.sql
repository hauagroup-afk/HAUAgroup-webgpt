-- Immutable, tenant-scoped audit history for administrator data changes.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  actor_role text not null check (actor_role in ('group_admin','company_admin')),
  company_id uuid references public.companies(id) on delete set null,
  action text not null check (action in ('insert','update','delete')),
  entity_type text not null,
  entity_id text not null,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;
grant all on public.admin_audit_logs to service_role;

create index if not exists admin_audit_logs_occurred_at_idx
  on public.admin_audit_logs (occurred_at desc);
create index if not exists admin_audit_logs_company_occurred_idx
  on public.admin_audit_logs (company_id, occurred_at desc);
create index if not exists admin_audit_logs_actor_occurred_idx
  on public.admin_audit_logs (actor_id, occurred_at desc);

create policy "admins read audit logs in scope"
on public.admin_audit_logs
for select
to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
      and (
        p.role = 'group_admin'
        or (p.role = 'company_admin' and p.company_id = admin_audit_logs.company_id)
      )
  )
);

create or replace function private.capture_admin_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_profile record;
  v_row jsonb;
  v_old jsonb;
  v_company_id uuid;
  v_entity_id text;
  v_columns text[];
begin
  if v_actor_id is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select p.id, p.display_name, p.role, p.company_id, p.is_active
    into v_profile
  from public.profiles p
  where p.id = v_actor_id;

  if not found or not v_profile.is_active
     or v_profile.role not in ('group_admin','company_admin') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_old := '{}'::jsonb;
  elsif tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_old := '{}'::jsonb;
  else
    v_row := to_jsonb(new);
    v_old := to_jsonb(old);
  end if;

  v_company_id := nullif(coalesce(v_row->>'company_id', v_old->>'company_id'), '')::uuid;
  if tg_table_name = 'companies' then
    v_company_id := coalesce(nullif(v_row->>'id','')::uuid, nullif(v_old->>'id','')::uuid);
  end if;

  if v_profile.role = 'company_admin'
     and (v_company_id is null or v_company_id <> v_profile.company_id) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  v_entity_id := coalesce(v_row->>'id', v_old->>'id', 'unknown');

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), array[]::text[])
      into v_columns
    from jsonb_each(v_row) n
    join jsonb_each(v_old) o on o.key = n.key
    where n.value is distinct from o.value
      and n.key not in (
        'email','phone','customer_name','customer_email','customer_phone',
        'shipping_address','message','review_text','notes','contract_url',
        'organization','contact_name'
      );
    if cardinality(v_columns) = 0 then
      return new;
    end if;
  else
    select coalesce(array_agg(k order by k), array[]::text[])
      into v_columns
    from jsonb_object_keys(v_row) as keys(k)
    where k not in (
      'email','phone','customer_name','customer_email','customer_phone',
      'shipping_address','message','review_text','notes','contract_url',
      'organization','contact_name'
    );
  end if;

  insert into public.admin_audit_logs (
    actor_id, actor_name, actor_role, company_id,
    action, entity_type, entity_id, metadata
  ) values (
    v_actor_id,
    coalesce(nullif(v_profile.display_name,''), 'Administrator'),
    v_profile.role,
    v_company_id,
    lower(tg_op),
    tg_table_name,
    v_entity_id,
    jsonb_build_object('changed_columns', v_columns)
  );

  if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

revoke all on function private.capture_admin_audit_log() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'categories','companies','inquiries','orders','partnership_investor_transactions',
    'partnership_investors','product_reviews','products','site_content'
  ] loop
    execute format('drop trigger if exists admin_audit_capture on public.%I', t);
    execute format(
      'create trigger admin_audit_capture after insert or update or delete on public.%I for each row execute function private.capture_admin_audit_log()',
      t
    );
  end loop;
end;
$$;
