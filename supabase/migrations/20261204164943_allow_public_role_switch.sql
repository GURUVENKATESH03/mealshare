-- Staging candidate: apply only after reconciling the production baseline.
-- Existing Firebase and Supabase identities both resolve through identity_links.
create or replace function mealshare_private.switch_public_role(requested_role text)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare actor public.profiles%rowtype; prior_role text; next_role_id bigint;
begin
  if requested_role is null or requested_role not in ('DONOR', 'RECEIVER') then
    raise exception 'Choose donor or receiver' using errcode = '22023';
  end if;
  select p.* into actor from mealshare_private.identity_links l
    join public.profiles p on p.id = l.profile_id
    where l.auth_user_id = mealshare_private.current_identity_id()
    for update of p;
  if not found or actor.is_active is false or actor.account_locked is true then
    raise exception 'An active account is required' using errcode = '42501';
  end if;
  select role_name into prior_role from public.roles where id = actor.role_id;
  if prior_role is null or prior_role not in ('DONOR', 'RECEIVER') then
    raise exception 'This account cannot change role here' using errcode = '42501';
  end if;
  if prior_role = requested_role then return prior_role; end if;
  select id into next_role_id from public.roles where role_name = requested_role;
  if next_role_id is null then raise exception 'Role unavailable' using errcode = '22023'; end if;
  update public.profiles set role_id = next_role_id, updated_at = now() at time zone 'UTC' where id = actor.id;
  insert into public.audit_logs(user_id, action, description, created_at)
    values(actor.id, 'USER_ROLE_CHANGED', 'Public role changed from ' || prior_role || ' to ' || requested_role, now() at time zone 'UTC');
  return requested_role;
end $$;

revoke all on function mealshare_private.switch_public_role(text) from public;
grant execute on function mealshare_private.switch_public_role(text) to anon, authenticated;
create or replace function public.mealshare_switch_public_role(requested_role text)
returns text language sql security invoker set search_path = pg_catalog
as $$ select mealshare_private.switch_public_role($1) $$;
revoke all on function public.mealshare_switch_public_role(text) from public;
grant execute on function public.mealshare_switch_public_role(text) to anon, authenticated;
