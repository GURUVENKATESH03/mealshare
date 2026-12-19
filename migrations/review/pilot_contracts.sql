-- Apply in isolated staging after the listing safety and live experience contracts.
begin;
create or replace function mealshare_private.publish_food_v2(details jsonb)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare listing_id text;
begin
  listing_id := mealshare_private.publish_food(details);
  -- Roll the entire publish back if an older publisher discards any declaration.
  if not exists (
    select 1
    from mealshare_private.listing_safety_details s
    join mealshare_private.food_disclosures f using (donation_id)
    where s.donation_id = listing_id::bigint
      and s.food_type = details->>'food_type'
      and s.prepared_at is not distinct from nullif(details->>'prepared_at','')::timestamptz
      and s.allergens = btrim(details->>'allergens')
      and s.storage_instructions = btrim(details->>'storage_instructions')
      and s.pickup_start = (details->>'pickup_start')::timestamptz
      and s.pickup_end = (details->>'pickup_end')::timestamptz
      and s.time_zone = details->>'time_zone'
      and s.handling_acknowledged_at is not null
      and details->'handling_acknowledged' = 'true'::jsonb
      and f.vegetarian is not distinct from (details->>'vegetarian')::boolean
      and f.nut_free is not distinct from (details->>'nut_free')::boolean
  ) then
    raise exception 'Food safety declarations could not be saved' using errcode='23514';
  end if;
  return listing_id;
end $$;
create or replace function public.mealshare_publish_food_v2(details jsonb)
returns text language sql set search_path = pg_catalog as $$
  select mealshare_private.publish_food_v2($1)
$$;

-- Recovery and role changes stay closed until the operator has rehearsed those flows.
create or replace function public.mealshare_pilot_capabilities_v1()
returns jsonb language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object(
    'publishing', to_regprocedure('mealshare_private.publish_food(jsonb)') is not null
      and to_regclass('mealshare_private.listing_safety_details') is not null
      and to_regclass('mealshare_private.food_disclosures') is not null,
    'incidents', coalesce(has_function_privilege(current_user,
      to_regprocedure('public.mealshare_report_request_incident(bigint,text)'), 'EXECUTE'), false),
    'recovery', false, 'role_switch', false
  )
$$;
revoke all on function mealshare_private.publish_food_v2(jsonb),
  public.mealshare_publish_food_v2(jsonb), public.mealshare_pilot_capabilities_v1() from public;
grant execute on function mealshare_private.publish_food_v2(jsonb),
  public.mealshare_publish_food_v2(jsonb), public.mealshare_pilot_capabilities_v1() to anon, authenticated;
commit;
