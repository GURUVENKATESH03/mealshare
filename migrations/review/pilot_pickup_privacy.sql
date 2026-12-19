-- Isolated staging only. Apply after listing_safety and live_experience.
begin;
CREATE OR REPLACE FUNCTION mealshare_private.my_pickups()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare actor_id bigint; result jsonb;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id::text,'claim_id',q.donation_request_id::text,'title',q.title,'city',q.city,
    'pickup_status',q.pickup_status,'pickup_mode',q.pickup_mode,
    'pickup_latitude',case when q.active_meeting and actor_id in (q.otp_holder_id,q.donor_id) then q.latitude end,
    'pickup_longitude',case when q.active_meeting and actor_id in (q.otp_holder_id,q.donor_id) then q.longitude end,
    'pickup_address',case when q.active_meeting and actor_id in (q.otp_holder_id,q.donor_id) then q.pickup_address end,
    'dropoff_address',null,
    'verification_code',case when q.active_meeting and q.otp_holder_id=actor_id then q.verification_code end,
    'otp_expires_at',case when q.active_meeting and q.otp_holder_id=actor_id then q.otp_expires_at end,
    'donor_can_verify',q.donor_id=actor_id and q.active_meeting,
    'can_reset_code',q.donor_id=actor_id and q.active_meeting and q.verification_attempts>=5 and q.code_reset_at is null,
    'can_unassign',q.runner_id=actor_id and q.pickup_mode='RUNNER' and q.pickup_status='EN_ROUTE',
    'can_release',actor_id in (q.donor_id,q.receiver_id) and q.pickup_status='EN_ROUTE',
    'can_report_incident',true,
    'needs_follow_up',q.pickup_status='COLLECTED' and q.otp_consumed_at<=statement_timestamp()-interval '24 hours',
    'can_share_location',false,'can_clear_location',false,
    'latitude',null,'longitude',null,'last_location_update',null
  ) order by q.created_at desc nulls last),'[]'::jsonb) into result
  from (
    select pt.*,d.latitude,d.longitude,d.title,d.pickup_address,d.city,d.donor_id,dr.pickup_mode,dr.runner_id,dr.receiver_id,dr.dropoff_address,
      dr.status='APPROVED' and d.status='RESERVED' and pt.pickup_status='EN_ROUTE'
      and pt.otp_holder_id=case when dr.pickup_mode='SELF' then dr.receiver_id else dr.runner_id end
      and mealshare_private.pickup_window_open(d.id,d.expiry_time,statement_timestamp()) as active_meeting
    from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id
    join public.donations d on d.id=dr.donation_id
    where actor_id in (dr.receiver_id,dr.runner_id,d.donor_id)
    order by pt.created_at desc nulls last,pt.id desc limit 100
  ) q;
  return result;
end $function$;


create or replace function mealshare_private.live_pickups() returns jsonb
language sql stable set search_path=pg_catalog as $$ select mealshare_private.my_pickups() $$;
create or replace function public.mealshare_my_pickups() returns jsonb
language sql stable set search_path=pg_catalog as $$ select mealshare_private.my_pickups() $$;
create or replace function public.mealshare_pickups_v2() returns jsonb
language sql stable set search_path=pg_catalog as $$ select mealshare_private.my_pickups() $$;
revoke all on function public.mealshare_my_pickups(), public.mealshare_pickups_v2() from public;
grant execute on function public.mealshare_my_pickups(), public.mealshare_pickups_v2() to anon,authenticated;

-- Contain old clients as well as new ones. Clearing an old position remains allowed.
create or replace function mealshare_private.reject_location_sample() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  if new.receiver_latitude is not null or new.receiver_longitude is not null then
    raise exception 'Live device tracking is paused' using errcode='42501';
  end if;
  return new;
end $$;
create trigger pilot_pause_tracking before insert or update of receiver_latitude,receiver_longitude
  on public.pickup_tracking for each row execute function mealshare_private.reject_location_sample();
commit;
