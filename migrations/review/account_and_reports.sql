-- Account and reporting RPCs. Private functions enforce the existing identity mapping.
create or replace function mealshare_private.account_details() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare result jsonb;
begin
  select jsonb_build_object('full_name',p.full_name,'city',p.city,'organization_name',p.organization_name,'phone_number',p.phone_number)
    into result from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
    where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if result is null then raise exception 'An active account is required' using errcode='42501'; end if;
  return result;
end $$;

create or replace function mealshare_private.update_account(details jsonb) returns void
language plpgsql security definer set search_path = pg_catalog as $$
declare actor bigint; name_value text:=btrim(details->>'full_name'); city_value text:=nullif(btrim(details->>'city'),''); organization_value text:=nullif(btrim(details->>'organization_name'),''); phone_value text:=nullif(btrim(details->>'phone_number'),'');
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
    where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if name_value is null or length(name_value) not between 1 and 150 or length(city_value)>100 or length(organization_value)>150 or length(phone_value)>30 then raise exception 'Invalid profile details' using errcode='22023'; end if;
  update public.profiles set full_name=name_value,city=city_value,organization_name=organization_value,phone_number=phone_value,updated_at=now() at time zone 'UTC' where id=actor;
end $$;

create or replace function mealshare_private.report_listing(donation_id bigint, reason text) returns void
language plpgsql security definer set search_path = pg_catalog as $$
declare actor bigint; reason_value text:=btrim($2);
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
    where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if reason_value is null or length(reason_value) not between 10 and 250 then raise exception 'Give a reason between 10 and 250 characters' using errcode='22023'; end if;
  if not exists(select 1 from public.donations d where d.id=$1 and d.status='AVAILABLE' and d.expiry_time>(now() at time zone 'UTC') and d.donor_id<>actor) then raise exception 'Listing unavailable' using errcode='22023'; end if;
  insert into public.reports(donation_id,reported_by,reason,status,created_at) values($1,actor,reason_value,'OPEN',now() at time zone 'UTC');
end $$;

revoke all on function mealshare_private.account_details(), mealshare_private.update_account(jsonb), mealshare_private.report_listing(bigint,text) from public;
grant execute on function mealshare_private.account_details(), mealshare_private.update_account(jsonb), mealshare_private.report_listing(bigint,text) to anon,authenticated;
create or replace function public.mealshare_account_details() returns jsonb language sql stable set search_path=pg_catalog as $$ select mealshare_private.account_details() $$;
create or replace function public.mealshare_update_account(details jsonb) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.update_account($1) $$;
create or replace function public.mealshare_report_listing(donation_id bigint, reason text) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.report_listing($1,$2) $$;
revoke all on function public.mealshare_account_details(),public.mealshare_update_account(jsonb),public.mealshare_report_listing(bigint,text) from public;
grant execute on function public.mealshare_account_details(),public.mealshare_update_account(jsonb),public.mealshare_report_listing(bigint,text) to anon,authenticated;
