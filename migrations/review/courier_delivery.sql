-- A courier collection and the receiver's final receipt are separate events.
create or replace function mealshare_private.verify_pickup(tracking_id bigint, entered_code text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; target_claim_id bigint; target_donation_id bigint; track public.pickup_tracking%rowtype; claim public.donation_requests%rowtype; donation public.donations%rowtype; attempts integer;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  select pt.donation_request_id,dr.donation_id into target_claim_id,target_donation_id from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id where pt.id=$1;
  if target_claim_id is null then raise exception 'Pickup not found' using errcode='22023'; end if;
  select d.* into donation from public.donations d where d.id=target_donation_id for update;
  if donation.donor_id is distinct from actor_id then raise exception 'Not permitted to verify this pickup' using errcode='42501'; end if;
  select dr.* into claim from public.donation_requests dr where dr.id=target_claim_id for update;
  select pt.* into track from public.pickup_tracking pt where pt.id=$1 for update;
  if not found then raise exception 'Pickup not found' using errcode='22023'; end if;
  if track.otp_consumed_at is not null or track.pickup_status in ('VERIFIED','COLLECTED','DELIVERED') then return jsonb_build_object('status','USED'); end if;
  if track.pickup_status is distinct from 'EN_ROUTE' then return jsonb_build_object('status','UNAVAILABLE'); end if;
  if track.verification_attempts>=5 then return jsonb_build_object('status','LOCKED'); end if;
  if track.otp_expires_at is null or track.otp_expires_at<=now() then return jsonb_build_object('status','EXPIRED'); end if;
  if $2 is distinct from track.verification_code or $2 !~ '^[0-9]{6}$' then
    attempts:=track.verification_attempts+1;
    update public.pickup_tracking set verification_attempts=attempts where id=track.id;
    return jsonb_build_object('status',case when attempts>=5 then 'LOCKED' else 'INVALID' end,'remaining_attempts',greatest(0,5-attempts));
  end if;
  update public.pickup_tracking set pickup_status=case when claim.pickup_mode='RUNNER' then 'COLLECTED' else 'VERIFIED' end,otp_consumed_at=now(),verification_code=null where id=track.id;
  if claim.pickup_mode='SELF' then update public.donation_requests set status='COMPLETED',completed_at=now() at time zone 'UTC' where id=claim.id; end if;
  update public.donations set status='PICKED_UP',updated_at=now() at time zone 'UTC' where id=donation.id;
  insert into public.notifications(user_id,title,message,type,is_read,created_at) values(claim.receiver_id,case when claim.pickup_mode='RUNNER' then 'Food collected by courier' else 'Pickup verified' end,case when claim.pickup_mode='RUNNER' then 'Your courier collected the food. Coordinate delivery in messages, then confirm receipt in Live Tracking.' else 'The donor verified your pickup.' end,'PICKUP_VERIFIED',false,now() at time zone 'UTC');
  return jsonb_build_object('status','VERIFIED');
end $$;

create or replace function mealshare_private.confirm_delivery(tracking_id bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint; target_claim bigint; target_donation bigint; claim public.donation_requests%rowtype; track public.pickup_tracking%rowtype;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='RECEIVER' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active receiver account is required' using errcode='42501'; end if;
  select pt.donation_request_id,dr.donation_id into target_claim,target_donation from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id where pt.id=$1;
  if target_claim is null then raise exception 'Pickup not found' using errcode='42501'; end if;
  perform 1 from public.donations d where d.id=target_donation for update;
  select dr.* into claim from public.donation_requests dr where dr.id=target_claim for update;
  select pt.* into track from public.pickup_tracking pt where pt.id=$1 for update;
  if claim.receiver_id is distinct from actor or claim.pickup_mode is distinct from 'RUNNER' then raise exception 'Not authorized to confirm this delivery' using errcode='42501'; end if;
  if track.pickup_status is distinct from 'COLLECTED' or claim.status is distinct from 'APPROVED' then raise exception 'This delivery cannot be confirmed' using errcode='22023'; end if;
  update public.pickup_tracking set pickup_status='DELIVERED',receiver_latitude=null,receiver_longitude=null,last_location_update=null where id=track.id;
  update public.donation_requests set status='COMPLETED',completed_at=now() at time zone 'UTC' where id=claim.id;
  if claim.runner_id is not null then insert into public.notifications(user_id,title,message,type,is_read,created_at) values(claim.runner_id,'Delivery confirmed','The receiver confirmed the food delivery.','DELIVERY_CONFIRMED',false,now() at time zone 'UTC'); end if;
end $$;
revoke all on function mealshare_private.confirm_delivery(bigint) from public;
grant execute on function mealshare_private.confirm_delivery(bigint) to anon,authenticated;
create or replace function public.mealshare_confirm_delivery(tracking_id bigint) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.confirm_delivery($1) $$;
revoke all on function public.mealshare_confirm_delivery(bigint) from public;
grant execute on function public.mealshare_confirm_delivery(bigint) to anon,authenticated;
