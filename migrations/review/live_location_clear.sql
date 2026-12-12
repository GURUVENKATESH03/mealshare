-- Targeted completion of the live-location opt-out action; no baseline migration is applied.
create function mealshare_private.clear_pickup_location(tracking_id bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor(); track public.pickup_tracking%rowtype;
begin
 select t.* into track from public.pickup_tracking t where t.id=$1 for update;
 if not found or track.otp_holder_id is distinct from actor then
   raise exception 'Only the current pickup holder can clear this location' using errcode='42501';
 end if;
 update public.pickup_tracking set receiver_latitude=null,receiver_longitude=null,last_location_update=null where id=$1;
end $$;
create function public.mealshare_clear_pickup_location(tracking_id bigint) returns void
language sql set search_path=pg_catalog as $$select mealshare_private.clear_pickup_location($1)$$;
revoke all on function mealshare_private.clear_pickup_location(bigint),public.mealshare_clear_pickup_location(bigint) from public;
grant execute on function mealshare_private.clear_pickup_location(bigint),public.mealshare_clear_pickup_location(bigint) to anon,authenticated;
