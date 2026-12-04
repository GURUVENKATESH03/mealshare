create table if not exists mealshare_private.saved_listings (
  profile_id bigint not null references public.profiles(id) on delete cascade,
  donation_id bigint not null references public.donations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, donation_id)
);
alter table mealshare_private.saved_listings enable row level security;
revoke all on mealshare_private.saved_listings from public,anon,authenticated;

create or replace function mealshare_private.saved_listing_ids() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint; result jsonb;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(s.donation_id::text),'[]'::jsonb) into result from mealshare_private.saved_listings s where s.profile_id=actor;
  return result;
end $$;
create or replace function mealshare_private.set_saved_listing(donation_id bigint, saved boolean) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if $2 is null then raise exception 'Invalid saved state' using errcode='22023'; end if;
  if $2 then
    if not exists(select 1 from public.donations d where d.id=$1 and d.status='AVAILABLE' and d.expiry_time>(now() at time zone 'UTC')) then raise exception 'Listing unavailable' using errcode='22023'; end if;
    insert into mealshare_private.saved_listings(profile_id,donation_id) values(actor,$1) on conflict do nothing;
  else delete from mealshare_private.saved_listings s where s.profile_id=actor and s.donation_id=$1; end if;
end $$;
revoke all on function mealshare_private.saved_listing_ids(),mealshare_private.set_saved_listing(bigint,boolean) from public;
grant execute on function mealshare_private.saved_listing_ids(),mealshare_private.set_saved_listing(bigint,boolean) to anon,authenticated;
create or replace function public.mealshare_saved_listing_ids() returns jsonb language sql stable set search_path=pg_catalog as $$ select mealshare_private.saved_listing_ids() $$;
create or replace function public.mealshare_set_saved_listing(donation_id bigint,saved boolean) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.set_saved_listing($1,$2) $$;
revoke all on function public.mealshare_saved_listing_ids(),public.mealshare_set_saved_listing(bigint,boolean) from public;
grant execute on function public.mealshare_saved_listing_ids(),public.mealshare_set_saved_listing(bigint,boolean) to anon,authenticated;
