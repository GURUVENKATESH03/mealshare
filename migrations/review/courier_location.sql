create or replace function mealshare_private.update_pickup_location(tracking_id bigint, latitude double precision, longitude double precision) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; track public.pickup_tracking%rowtype;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if $2 is null or $2 not between -90 and 90 or $3 is null or $3 not between -180 and 180 then raise exception 'Invalid location' using errcode='22023'; end if;
  select t.* into track from public.pickup_tracking t where t.id=$1 for update;
  if not found or track.otp_holder_id is distinct from actor_id then raise exception 'Not permitted to update this pickup' using errcode='42501'; end if;
  if track.pickup_status not in ('EN_ROUTE','COLLECTED') then raise exception 'This pickup is not active' using errcode='22023'; end if;
  update public.pickup_tracking set receiver_latitude=$2,receiver_longitude=$3,last_location_update=now() where id=track.id;
end $$;

create or replace function mealshare_private.my_pickups() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor_id bigint; result jsonb;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'claim_id',q.donation_request_id::text,'title',q.title,'pickup_address',q.pickup_address,'city',q.city,'pickup_status',q.pickup_status,'pickup_mode',q.pickup_mode,'verification_code',case when q.otp_holder_id=actor_id and q.pickup_status='EN_ROUTE' then q.verification_code else null end,'otp_expires_at',case when q.otp_holder_id=actor_id and q.pickup_status='EN_ROUTE' then q.otp_expires_at else null end,'donor_can_verify',q.donor_id=actor_id and q.pickup_status='EN_ROUTE','can_share_location',q.otp_holder_id=actor_id and q.pickup_status in ('EN_ROUTE','COLLECTED'),'latitude',case when q.pickup_status in ('EN_ROUTE','COLLECTED') then q.receiver_latitude else null end,'longitude',case when q.pickup_status in ('EN_ROUTE','COLLECTED') then q.receiver_longitude else null end,'last_location_update',case when q.pickup_status in ('EN_ROUTE','COLLECTED') then q.last_location_update else null end) order by q.created_at desc nulls last),'[]'::jsonb) into result
  from (select pt.*,d.title,d.pickup_address,d.city,d.donor_id,dr.pickup_mode from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id join public.donations d on d.id=dr.donation_id where actor_id in (dr.receiver_id,dr.runner_id,d.donor_id) order by pt.created_at desc nulls last limit 100) q;
  return result;
end $$;
