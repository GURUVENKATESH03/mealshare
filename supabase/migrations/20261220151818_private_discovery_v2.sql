create table if not exists mealshare_private.listing_safety_details (
  donation_id bigint primary key references public.donations(id) on delete cascade,
  food_type text not null check (food_type in ('Prepared','Packaged','Fresh produce','Other')),
  prepared_at timestamptz,
  allergens text not null check (length(btrim(allergens)) between 1 and 1000),
  storage_instructions text not null check (length(btrim(storage_instructions)) between 1 and 500),
  pickup_start timestamptz not null,
  pickup_end timestamptz not null,
  time_zone text not null check (length(time_zone) between 1 and 100),
  handling_acknowledged_at timestamptz not null,
  check (pickup_start < pickup_end)
);
alter table mealshare_private.listing_safety_details enable row level security;
revoke all on mealshare_private.listing_safety_details from public, anon, authenticated;
alter table mealshare_private.listing_safety_details add column if not exists base_description text;
-- Rounding offers only coarse location; it is not anonymity or a substitute for an access-control policy.
create or replace function mealshare_private.mealshare_list_available() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
  if mealshare_private.current_identity_id() is null or not exists (select 1 from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true) then raise exception 'An active MealShare account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'title',q.title,'description',q.description,'category',q.category_name,'quantity',q.quantity,'quantity_unit',q.quantity_unit,'city',q.city,'supports_dropoff',false,'location_precision','coarse','image_url',q.image_url,'latitude',round(q.latitude::numeric,2)::double precision,'longitude',round(q.longitude::numeric,2)::double precision,'expiry_time',q.expiry_time at time zone 'UTC','pickup_start',q.pickup_start,'pickup_end',q.pickup_end,'time_zone',q.time_zone,'donor_name',q.donor_name,'donor_rating',q.donor_rating,'rating_count',q.rating_count) order by q.expiry_time),'[]'::jsonb) into result
  from (select d.id,d.title,d.description,c.category_name,d.quantity,d.quantity_unit,d.city,d.image_url,d.latitude,d.longitude,d.expiry_time,s.pickup_start,s.pickup_end,s.time_zone,coalesce(nullif(p.organization_name,''),p.full_name) as donor_name,ratings.donor_rating,coalesce(ratings.rating_count,0) as rating_count from public.donations d join public.profiles p on p.id=d.donor_id left join public.food_categories c on c.id=d.category_id left join mealshare_private.listing_safety_details s on s.donation_id=d.id left join lateral (select round(avg(rt.rating)::numeric,1) as donor_rating,count(*) as rating_count from public.ratings rt where rt.donor_id=d.donor_id) ratings on true where d.status='AVAILABLE' and d.expiry_time>(now() at time zone 'UTC') and (s.donation_id is null or s.pickup_end>now()) and p.is_active is distinct from false and p.account_locked is distinct from true order by d.expiry_time limit 100) q;
  return result;
end $$;

-- Legacy discovery must use the same column allowlist.
create or replace function public.mealshare_list_available() returns jsonb
language sql stable set search_path=pg_catalog as $$
  select mealshare_private.mealshare_list_available()
$$;
create or replace function public.mealshare_discovery_v2() returns jsonb
language sql stable set search_path=pg_catalog as $$
  select public.mealshare_live_listings()
$$;
revoke all on function public.mealshare_list_available(), public.mealshare_discovery_v2() from public;
grant execute on function public.mealshare_list_available(), public.mealshare_discovery_v2() to anon, authenticated;
revoke all on function mealshare_private.mealshare_list_available() from public;
grant execute on function mealshare_private.mealshare_list_available() to anon, authenticated;
notify pgrst, 'reload schema';
