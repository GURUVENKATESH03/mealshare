create or replace function mealshare_private.edit_donation(donation_id bigint, details jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint; item public.donations%rowtype; new_title text:=btrim(details->>'title'); new_description text:=btrim(details->>'description'); new_expiry timestamptz;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  select d.* into item from public.donations d where d.id=$1 for update;
  if not found or item.donor_id<>actor then raise exception 'Listing not found' using errcode='42501'; end if;
  if item.status<>'AVAILABLE' or exists(select 1 from public.donation_requests r where r.donation_id=item.id and r.status in ('PENDING','APPROVED')) then raise exception 'Only available listings without active requests can be edited' using errcode='22023'; end if;
  new_expiry:=(details->>'expiry_time')::timestamptz;
  if new_title is null or length(new_title) not between 1 and 160 or new_description is null or length(new_description) not between 1 and 5000 or new_expiry is null or new_expiry<=now() then raise exception 'Invalid listing details' using errcode='22023'; end if;
  update public.donations set title=new_title,description=new_description,expiry_time=new_expiry at time zone 'UTC',updated_at=now() at time zone 'UTC' where id=item.id;
end $$;
create or replace function mealshare_private.donation_for_edit(donation_id bigint) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint; result jsonb;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  select jsonb_build_object('title',d.title,'description',d.description,'expiry_time',d.expiry_time at time zone 'UTC') into result from public.donations d where d.id=$1 and d.donor_id=actor and d.status='AVAILABLE' and not exists(select 1 from public.donation_requests r where r.donation_id=d.id and r.status in ('PENDING','APPROVED'));
  if result is null then raise exception 'Only available listings without active requests can be edited' using errcode='22023'; end if;
  return result;
end $$;
revoke all on function mealshare_private.edit_donation(bigint,jsonb),mealshare_private.donation_for_edit(bigint) from public;
grant execute on function mealshare_private.edit_donation(bigint,jsonb),mealshare_private.donation_for_edit(bigint) to anon,authenticated;
create or replace function public.mealshare_edit_donation(donation_id bigint,details jsonb) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.edit_donation($1,$2) $$;
create or replace function public.mealshare_donation_for_edit(donation_id bigint) returns jsonb language sql stable set search_path=pg_catalog as $$ select mealshare_private.donation_for_edit($1) $$;
revoke all on function public.mealshare_edit_donation(bigint,jsonb),public.mealshare_donation_for_edit(bigint) from public;
grant execute on function public.mealshare_edit_donation(bigint,jsonb),public.mealshare_donation_for_edit(bigint) to anon,authenticated;
