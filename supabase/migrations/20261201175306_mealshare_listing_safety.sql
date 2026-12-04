-- Staging candidate. Requires the existing MealShare schema and identity bridge.
-- Reconcile the remote baseline before applying this or any other migration.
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

create or replace function mealshare_private.listing_description(
  base_description text, food_type text, prepared_at timestamptz, allergens text,
  storage_instructions text, pickup_start timestamptz, pickup_end timestamptz, time_zone text
) returns text language sql stable set search_path=pg_catalog as $$
  select concat_ws(E'\n\n', $1, 'Food type: '||$2,
    'Prepared at: '||to_char($3 at time zone $8,'YYYY-MM-DD HH24:MI')||' ('||$8||')',
    'Ingredients and allergens (donor-provided): '||$4,
    'Storage instructions (donor-provided): '||$5,
    'Pickup window: '||to_char($6 at time zone $8,'YYYY-MM-DD HH24:MI')||' to '||
      to_char($7 at time zone $8,'YYYY-MM-DD HH24:MI')||' ('||$8||')');
$$;
revoke all on function mealshare_private.listing_description(text,text,timestamptz,text,text,timestamptz,timestamptz,text) from public,anon,authenticated;

create or replace function mealshare_private.mealshare_create_donation(details jsonb)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor bigint; new_id bigint; category_value bigint; quantity_value integer;
  title_value text:=btrim(details->>'title'); description_value text:=btrim(details->>'description');
  base_value text:=nullif(btrim(details->>'base_description'),'');
  unit_value text:=btrim(details->>'quantity_unit'); city_value text:=btrim(details->>'city');
  address_value text:=btrim(details->>'pickup_address'); image_value text:=nullif(btrim(details->>'image_url'),'');
  food_type_value text:=details->>'food_type'; allergen_value text:=btrim(details->>'allergens');
  storage_value text:=btrim(details->>'storage_instructions'); zone_value text:=details->>'time_zone';
  latitude_value double precision; longitude_value double precision; expiry_value timestamptz;
  prepared_value timestamptz; pickup_start_value timestamptz; pickup_end_value timestamptz;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  if title_value is null or length(title_value) not between 1 and 160 or description_value is null or length(description_value) not between 1 and 5000
    or unit_value is null or length(unit_value) not between 1 and 50 or city_value is null or length(city_value) not between 1 and 100
    or address_value is null or length(address_value) not between 1 and 250 then raise exception 'Please provide valid listing details' using errcode='22023'; end if;
  quantity_value:=(details->>'quantity')::integer; latitude_value:=(details->>'latitude')::double precision; longitude_value:=(details->>'longitude')::double precision;
  expiry_value:=(details->>'expiry_time')::timestamptz; category_value:=(details->>'category_id')::bigint;
  prepared_value:=nullif(details->>'prepared_at','')::timestamptz; pickup_start_value:=(details->>'pickup_start')::timestamptz; pickup_end_value:=(details->>'pickup_end')::timestamptz;
  if quantity_value is null or quantity_value<1 or latitude_value is null or latitude_value not between -90 and 90 or longitude_value is null or longitude_value not between -180 and 180
    or expiry_value is null or expiry_value<=now() or category_value is null or not exists(select 1 from public.food_categories c where c.id=category_value)
    then raise exception 'Category, quantity, location, or expiry time is invalid' using errcode='22023'; end if;
  if food_type_value is null or food_type_value not in ('Prepared','Packaged','Fresh produce','Other') or allergen_value is null or length(allergen_value) not between 1 and 1000
    or storage_value is null or length(storage_value) not between 1 and 500 or zone_value is null or length(zone_value)>100
    or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=zone_value)
    or pickup_start_value is null or pickup_end_value is null or pickup_start_value>=pickup_end_value or pickup_end_value<=now() or pickup_end_value>expiry_value
    or (prepared_value is not null and prepared_value>now()) or details->'handling_acknowledged' is distinct from 'true'::jsonb
    then raise exception 'Provide valid food safety and pickup information' using errcode='22023'; end if;
  if image_value is not null and (length(image_value)>255 or image_value !~* '^https://') then raise exception 'Image URL must be an HTTPS URL of at most 255 characters' using errcode='22023'; end if;
  if base_value is not null then
    description_value:=mealshare_private.listing_description(base_value,food_type_value,prepared_value,allergen_value,storage_value,pickup_start_value,pickup_end_value,zone_value);
    if length(description_value)>5000 then raise exception 'Food details must be 5,000 characters or fewer in total' using errcode='22023'; end if;
  end if;
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,image_url,status,is_emergency,created_at,updated_at,category_id)
    values(actor,title_value,description_value,quantity_value,unit_value,city_value,address_value,latitude_value,longitude_value,expiry_value at time zone 'UTC',image_value,'AVAILABLE',false,now() at time zone 'UTC',now() at time zone 'UTC',category_value) returning id into new_id;
  insert into mealshare_private.listing_safety_details(donation_id,food_type,prepared_at,allergens,storage_instructions,pickup_start,pickup_end,time_zone,handling_acknowledged_at,base_description)
    values(new_id,food_type_value,prepared_value,allergen_value,storage_value,pickup_start_value,pickup_end_value,zone_value,now(),base_value);
  return new_id::text;
end $$;

-- A cancellation may reopen food only while both deadlines remain open.
create or replace function mealshare_private.cancel_claim(claim_id bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; donation_id_value bigint; donation public.donations%rowtype; claim public.donation_requests%rowtype;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='RECEIVER' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active receiver account is required' using errcode='42501'; end if;
  select dr.donation_id into donation_id_value from public.donation_requests dr where dr.id=$1 and dr.receiver_id=actor_id;
  if donation_id_value is null then raise exception 'Request not found' using errcode='42501'; end if;
  select d.* into donation from public.donations d where d.id=donation_id_value for update;
  select dr.* into claim from public.donation_requests dr where dr.id=$1 for update;
  if claim.status not in ('PENDING','APPROVED') then raise exception 'Request cannot be cancelled' using errcode='22023'; end if;
  if exists(select 1 from public.pickup_tracking t where t.donation_request_id=claim.id and t.pickup_status is distinct from 'CANCELLED') then
    raise exception 'An active or completed pickup cannot be cancelled here' using errcode='22023';
  end if;
  update public.donation_requests set status='CANCELLED',dropoff_address=null where id=claim.id;
  if claim.status='APPROVED' and donation.status='RESERVED' then
    update public.donations set status=case when expiry_time is null or expiry_time<=(now() at time zone 'UTC')
      or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=donation.id and s.pickup_end<=now())
      then 'EXPIRED' else 'AVAILABLE' end, updated_at=now() at time zone 'UTC' where id=donation.id;
  end if;
  insert into public.notifications(user_id,title,message,type,is_read,created_at) values(donation.donor_id,'Food request cancelled','A receiver cancelled their request.','CLAIM_CANCELLED',false,now() at time zone 'UTC');
end $$;

-- Starting a pickup is a separate transition and must repeat the deadline
-- check under the same donation row lock used by claim approval.
create or replace function mealshare_private.start_pickup(claim_id bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; actor_role text; actor_name text; actor_phone text; target_donation_id bigint; claim public.donation_requests%rowtype; donation public.donations%rowtype; bytes bytea; number_value bigint; code_value text;
begin
  select p.id,r.role_name,p.full_name,p.phone_number into actor_id,actor_role,actor_name,actor_phone from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  select dr.donation_id into target_donation_id from public.donation_requests dr where dr.id=$1;
  if target_donation_id is null then raise exception 'Request not found' using errcode='22023'; end if;
  select d.* into donation from public.donations d where d.id=target_donation_id for update;
  select dr.* into claim from public.donation_requests dr where dr.id=$1 for update;
  if not found or claim.status is distinct from 'APPROVED' then raise exception 'This request is not approved' using errcode='22023'; end if;
  if not ((claim.pickup_mode='SELF' and actor_role='RECEIVER' and claim.receiver_id=actor_id) or (claim.pickup_mode='RUNNER' and actor_role='RUNNER' and claim.runner_id is null)) then raise exception 'Not authorized to start this pickup' using errcode='42501'; end if;
  if donation.status is distinct from 'RESERVED'
    or not mealshare_private.pickup_window_open(donation.id, donation.expiry_time, clock_timestamp())
    or exists(select 1 from public.pickup_tracking t where t.donation_request_id=claim.id and t.pickup_status is distinct from 'CANCELLED')
    then raise exception 'Pickup is unavailable' using errcode='22023'; end if;
  if claim.pickup_mode='RUNNER' then update public.donation_requests set runner_id=actor_id where id=claim.id; end if;
  bytes:=extensions.gen_random_bytes(4);
  number_value:=(get_byte(bytes,0)::bigint*16777216+get_byte(bytes,1)::bigint*65536+get_byte(bytes,2)::bigint*256+get_byte(bytes,3)::bigint)%1000000;
  code_value:=lpad(number_value::text,6,'0');
  insert into public.pickup_tracking(donation_request_id,pickup_person_name,pickup_phone,pickup_status,pickup_time,verification_code,otp_holder_id,otp_expires_at,verification_attempts,created_at)
    values(claim.id,actor_name,actor_phone,'EN_ROUTE',now() at time zone 'UTC',code_value,actor_id,now()+interval '30 minutes',0,now() at time zone 'UTC')
    on conflict (donation_request_id) do update set
      pickup_person_name=excluded.pickup_person_name,pickup_phone=excluded.pickup_phone,pickup_status='EN_ROUTE',
      pickup_time=excluded.pickup_time,verification_code=excluded.verification_code,otp_holder_id=excluded.otp_holder_id,
      otp_expires_at=excluded.otp_expires_at,otp_consumed_at=null,verification_attempts=0,code_reset_at=null,
      receiver_latitude=null,receiver_longitude=null,last_location_update=null,created_at=excluded.created_at;
  insert into public.notifications(user_id,title,message,type,is_read,created_at) values(donation.donor_id,'Pickup started','The pickup is on its way.','PICKUP_STARTED',false,now() at time zone 'UTC');
end $$;

-- Legacy listings remain governed by their existing expiry timestamp until
-- their owners supply structured data; no missing safety facts are invented.
create or replace function mealshare_private.claim_for_pickup(donation_id bigint, pickup_mode text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; donation public.donations%rowtype;
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='RECEIVER' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active receiver account is required' using errcode='42501'; end if;
  if $2 is null or $2 not in ('SELF','RUNNER') then raise exception 'Invalid pickup mode' using errcode='22023'; end if;
  -- Serialize a receiver's requests across listings before acquiring a donation lock.
  perform pg_advisory_xact_lock(hashtextextended('mealshare-active-requests:'||actor_id::text,0));
  select d.* into donation from public.donations d where d.id=$1 for update;
  if not found or donation.status is distinct from 'AVAILABLE' or donation.expiry_time is null or donation.expiry_time <= (now() at time zone 'UTC')
    or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=donation.id and s.pickup_end<=now())
    then raise exception 'This food is no longer available' using errcode='22023'; end if;
  if exists(select 1 from public.donation_requests dr where dr.donation_id=donation.id and dr.receiver_id=actor_id and dr.status in ('PENDING','APPROVED')) then raise exception 'You already have an active request for this food' using errcode='23505'; end if;
  if (
    select count(*) from public.donation_requests dr join public.donations d on d.id=dr.donation_id
    left join mealshare_private.listing_safety_details s on s.donation_id=d.id
    where dr.receiver_id=actor_id and dr.status in ('PENDING','APPROVED')
      and d.status in ('AVAILABLE','RESERVED') and d.expiry_time>clock_timestamp() at time zone 'UTC'
      and (s.donation_id is null or s.pickup_end>clock_timestamp())
  )>=5 then
    raise exception 'You can have up to five active food requests. Finish or cancel a request before starting another.' using errcode='22023';
  end if;
  insert into public.donation_requests(donation_id,receiver_id,status,requested_at,pickup_mode) values(donation.id,actor_id,'PENDING',now() at time zone 'UTC',$2);
  insert into public.notifications(user_id,title,message,type,is_read,created_at) values(donation.donor_id,'New food request','A receiver requested one of your listings.','CLAIM_RECEIVED',false,now() at time zone 'UTC');
end $$;

create or replace function mealshare_private.review_claim(claim_id bigint, decision text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; target_donation_id bigint; donation public.donations%rowtype; target_claim public.donation_requests%rowtype; action_at timestamp:=now() at time zone 'UTC';
begin
  select p.id into actor_id from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  if $2 is null or $2 not in ('APPROVE','REJECT') then raise exception 'Invalid decision' using errcode='22023'; end if;
  select dr.donation_id into target_donation_id from public.donation_requests dr where dr.id=$1;
  if target_donation_id is null then raise exception 'Request not found' using errcode='22023'; end if;
  select d.* into donation from public.donations d where d.id=target_donation_id for update;
  if donation.donor_id is distinct from actor_id then raise exception 'Not permitted to review this request' using errcode='42501'; end if;
  select dr.* into target_claim from public.donation_requests dr where dr.id=$1 for update;
  if target_claim.status is distinct from 'PENDING' then raise exception 'This request is no longer pending' using errcode='22023'; end if;
  if $2='APPROVE' then
    if donation.status is distinct from 'AVAILABLE' or donation.expiry_time is null or donation.expiry_time<=action_at
      or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=donation.id and s.pickup_end<=now())
      then raise exception 'This food is no longer available' using errcode='22023'; end if;
    update public.donations set status='RESERVED',updated_at=action_at where id=donation.id;
    update public.donation_requests set status='APPROVED',approved_at=action_at where id=target_claim.id;
    insert into public.notifications(user_id,title,message,type,is_read,created_at) select dr.receiver_id,'Food request not selected','Another request was approved for this food.','CLAIM_COMPETING_REJECTED',false,action_at from public.donation_requests dr where dr.donation_id=donation.id and dr.id<>target_claim.id and dr.status='PENDING';
    update public.donation_requests set status='REJECTED',dropoff_address=null,rejected_at=action_at where donation_id=donation.id and id<>target_claim.id and status='PENDING';
    insert into public.notifications(user_id,title,message,type,is_read,created_at) values(target_claim.receiver_id,'Food request approved','The donor approved your request.','CLAIM_APPROVED',false,action_at);
  else
    update public.donation_requests set status='REJECTED',dropoff_address=null,rejected_at=action_at where id=target_claim.id;
    insert into public.notifications(user_id,title,message,type,is_read,created_at) values(target_claim.receiver_id,'Food request declined','The donor declined your request.','CLAIM_REJECTED',false,action_at);
  end if;
end $$;

-- Keep the pre-existing public wrappers. These replacements keep their signatures.
create or replace function mealshare_private.pickup_window_open(
  donation_id bigint, expiry_time timestamp without time zone, check_time timestamptz
) returns boolean language sql stable set search_path=pg_catalog as $$
  select coalesce($2 > ($3 at time zone 'UTC'), false)
    and not exists (
      select 1 from mealshare_private.listing_safety_details s
      where s.donation_id=$1 and ($3<s.pickup_start or $3>=s.pickup_end)
    );
$$;
revoke all on function mealshare_private.pickup_window_open(bigint,timestamp without time zone,timestamptz) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION mealshare_private.verify_pickup(tracking_id bigint, entered_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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
  if claim.status is distinct from 'APPROVED' or donation.status is distinct from 'RESERVED' then return jsonb_build_object('status','UNAVAILABLE'); end if;
  if not mealshare_private.pickup_window_open(donation.id, donation.expiry_time, clock_timestamp()) then return jsonb_build_object('status','WINDOW_CLOSED'); end if;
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
end $function$;

CREATE OR REPLACE FUNCTION mealshare_private.runner_jobs()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor_id bigint; result jsonb;
BEGIN
 SELECT p.id INTO actor_id FROM mealshare_private.identity_links l JOIN public.profiles p ON p.id=l.profile_id JOIN public.roles r ON r.id=p.role_id
 WHERE l.auth_user_id=mealshare_private.current_identity_id() AND r.role_name='RUNNER' AND p.is_active IS DISTINCT FROM FALSE AND p.account_locked IS DISTINCT FROM TRUE;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'An active courier account is required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'title',q.title,'city',q.city) ORDER BY q.approved_at),'[]'::jsonb)
 INTO result FROM (SELECT dr.id,d.title,d.city,dr.approved_at FROM public.donation_requests dr JOIN public.donations d ON d.id=dr.donation_id
 WHERE dr.status='APPROVED' AND dr.pickup_mode='RUNNER' AND dr.runner_id IS NULL AND d.status='RESERVED'
 AND mealshare_private.pickup_window_open(d.id, d.expiry_time, statement_timestamp())
 AND NOT EXISTS(SELECT 1 FROM public.pickup_tracking pt WHERE pt.donation_request_id=dr.id AND pt.pickup_status IS DISTINCT FROM 'CANCELLED')
 ORDER BY dr.approved_at LIMIT 100) q;
 RETURN result;
END;$function$;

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
    'pickup_address',case when q.pickup_status='EN_ROUTE' and q.otp_holder_id=actor_id then q.pickup_address end,
    'dropoff_address',case when q.pickup_status='COLLECTED' and actor_id in (q.otp_holder_id,q.receiver_id) then q.dropoff_address end,
    'verification_code',case when q.otp_holder_id=actor_id and q.pickup_status='EN_ROUTE' then q.verification_code end,
    'otp_expires_at',case when q.otp_holder_id=actor_id and q.pickup_status='EN_ROUTE' then q.otp_expires_at end,
    'donor_can_verify',q.donor_id=actor_id and q.pickup_status='EN_ROUTE',
    'can_reset_code',q.donor_id=actor_id and q.pickup_status='EN_ROUTE' and q.verification_attempts>=5 and q.code_reset_at is null,
    'can_unassign',q.runner_id=actor_id and q.pickup_mode='RUNNER' and q.pickup_status='EN_ROUTE',
    'can_release',actor_id in (q.donor_id,q.receiver_id) and q.pickup_status='EN_ROUTE',
    'can_report_incident',true,
    'needs_follow_up',q.pickup_status='COLLECTED' and q.otp_consumed_at<=statement_timestamp()-interval '24 hours',
    'can_share_location',q.otp_holder_id=actor_id and q.pickup_status in ('EN_ROUTE','COLLECTED'),
    'can_clear_location',true,
    'latitude',case when q.show_location then q.receiver_latitude end,
    'longitude',case when q.show_location then q.receiver_longitude end,
    'last_location_update',case when q.show_location then q.last_location_update end
  ) order by q.created_at desc nulls last),'[]'::jsonb) into result
  from (
    select pt.*,d.title,d.pickup_address,d.city,d.donor_id,dr.pickup_mode,dr.runner_id,dr.receiver_id,dr.dropoff_address,
      pt.pickup_status in ('EN_ROUTE','COLLECTED') and pt.last_location_update>statement_timestamp()-interval '2 minutes' as show_location
    from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id
    join public.donations d on d.id=dr.donation_id
    where actor_id in (dr.receiver_id,dr.runner_id,d.donor_id)
    order by pt.created_at desc nulls last,pt.id desc limit 100
  ) q;
  return result;
end $function$;

-- The old claim entry point follows the same rules, including the structured end time.
create or replace function mealshare_private.mealshare_claim_donation(donation_id bigint)
returns void language sql security definer set search_path=pg_catalog as $$
  select mealshare_private.claim_for_pickup($1,'SELF');
$$;
revoke all on function mealshare_private.mealshare_claim_donation(bigint) from public;
grant execute on function mealshare_private.mealshare_claim_donation(bigint) to anon,authenticated;

CREATE OR REPLACE FUNCTION mealshare_private.rotate_pickup_code(tracking_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor_id bigint; track public.pickup_tracking%ROWTYPE; item public.donations%ROWTYPE; bytes bytea; number_value bigint; at_time timestamptz;
BEGIN
 SELECT p.id INTO actor_id FROM mealshare_private.identity_links l JOIN public.profiles p ON p.id=l.profile_id
 WHERE l.auth_user_id=mealshare_private.current_identity_id() AND p.is_active IS DISTINCT FROM FALSE AND p.account_locked IS DISTINCT FROM TRUE;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'An active account is required' USING ERRCODE='42501'; END IF;
 SELECT d.* INTO item FROM public.pickup_tracking t JOIN public.donation_requests dr ON dr.id=t.donation_request_id
 JOIN public.donations d ON d.id=dr.donation_id WHERE t.id=$1 FOR UPDATE OF d;
 SELECT t.* INTO track FROM public.pickup_tracking t WHERE t.id=$1 FOR UPDATE;
 IF NOT FOUND OR track.otp_holder_id IS DISTINCT FROM actor_id THEN RAISE EXCEPTION 'Not permitted to renew this code' USING ERRCODE='42501'; END IF;
 IF track.pickup_status IS DISTINCT FROM 'EN_ROUTE' OR track.otp_consumed_at IS NOT NULL OR track.verification_attempts>=5 THEN RAISE EXCEPTION 'This code cannot be renewed' USING ERRCODE='22023'; END IF;
 at_time:=clock_timestamp();
 IF item.status IS DISTINCT FROM 'RESERVED' OR NOT mealshare_private.pickup_window_open(item.id,item.expiry_time,at_time) THEN
   RAISE EXCEPTION 'The pickup window has closed' USING ERRCODE='22023';
 END IF;
 bytes:=extensions.gen_random_bytes(4);
 number_value:=(get_byte(bytes,0)::bigint*16777216+get_byte(bytes,1)::bigint*65536+get_byte(bytes,2)::bigint*256+get_byte(bytes,3)::bigint)%1000000;
 UPDATE public.pickup_tracking SET verification_code=lpad(number_value::text,6,'0'),otp_expires_at=at_time+interval '30 minutes' WHERE id=track.id;
END;$function$;

create or replace function mealshare_private.clear_pickup_location(tracking_id bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor_id bigint;
begin
  select p.id into actor_id
  from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
  where l.auth_user_id=mealshare_private.current_identity_id()
    and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;

  update public.pickup_tracking
  set receiver_latitude=null, receiver_longitude=null, last_location_update=null
  where id=$1 and otp_holder_id=actor_id;
  if not found then raise exception 'Not permitted to clear this pickup location' using errcode='42501'; end if;
end $$;

create or replace function public.mealshare_clear_pickup_location(tracking_id bigint)
returns void language sql set search_path=pg_catalog as $$
  select mealshare_private.clear_pickup_location($1);
$$;
revoke all on function mealshare_private.clear_pickup_location(bigint), public.mealshare_clear_pickup_location(bigint) from public;
grant execute on function mealshare_private.clear_pickup_location(bigint), public.mealshare_clear_pickup_location(bigint) to anon,authenticated;

alter table public.pickup_tracking add column if not exists code_reset_at timestamptz;

-- A cancelled courier assignment can be accepted again until the deadline.
CREATE OR REPLACE FUNCTION mealshare_private.my_claims()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor_id bigint; actor_role text; result jsonb;
BEGIN
 SELECT p.id,r.role_name INTO actor_id,actor_role FROM mealshare_private.identity_links l JOIN public.profiles p ON p.id=l.profile_id JOIN public.roles r ON r.id=p.role_id
 WHERE l.auth_user_id=mealshare_private.current_identity_id() AND p.is_active IS DISTINCT FROM FALSE AND p.account_locked IS DISTINCT FROM TRUE;
 IF actor_id IS NULL OR actor_role NOT IN ('DONOR','RECEIVER') THEN RAISE EXCEPTION 'An active donor or receiver account is required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'title',q.title,'receiver_name',q.receiver_name,'status',q.status,'pickup_mode',q.pickup_mode,'runner_assigned',q.runner_id IS NOT NULL,'pickup_started',q.pickup_started,'can_release',actor_role='DONOR' and q.status='APPROVED' and (not q.pickup_started or q.pickup_status='EN_ROUTE'),'can_report_incident',true,'can_collect_self',actor_role='RECEIVER' and q.status='APPROVED' and q.pickup_mode='RUNNER' and q.runner_id is null and not q.pickup_started,'requested_at',q.requested_at AT TIME ZONE 'UTC') ORDER BY q.requested_at DESC NULLS LAST),'[]'::jsonb)
 INTO result FROM (SELECT dr.id,d.title,p.full_name AS receiver_name,dr.status,dr.pickup_mode,dr.runner_id,dr.requested_at,(t.id is not null and t.pickup_status is distinct from 'CANCELLED') AS pickup_started,t.pickup_status
 FROM public.donation_requests dr JOIN public.donations d ON d.id=dr.donation_id JOIN public.profiles p ON p.id=dr.receiver_id LEFT JOIN public.pickup_tracking t ON t.donation_request_id=dr.id
 WHERE (actor_role='DONOR' AND d.donor_id=actor_id) OR (actor_role='RECEIVER' AND dr.receiver_id=actor_id)
 ORDER BY dr.requested_at DESC NULLS LAST LIMIT 200) q;
 RETURN result;
END;$function$;

create or replace function mealshare_private.recover_pickup(claim_id bigint, action text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor_id bigint; actor_role text; item_id bigint;
  item public.donations%rowtype; claim public.donation_requests%rowtype; track public.pickup_tracking%rowtype;
  at_time timestamptz; recipients bigint[]; message_text text; code_bytes bytea; code_value bigint;
begin
  select p.id,r.role_name into actor_id,actor_role
    from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
    where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  select dr.donation_id into item_id from public.donation_requests dr where dr.id=$1;
  select d.* into item from public.donations d where d.id=item_id for update;
  select dr.* into claim from public.donation_requests dr where dr.id=$1 for update;
  if not found then raise exception 'Request not found' using errcode='42501'; end if;
  select t.* into track from public.pickup_tracking t where t.donation_request_id=claim.id for update;

  if $2='RELEASE' and ((actor_role='DONOR' and item.donor_id=actor_id) or (actor_role='RECEIVER' and claim.receiver_id=actor_id)) then
    null;
  elsif $2='UNASSIGN' and actor_role='RUNNER' and claim.runner_id=actor_id then
    null;
  elsif $2='RESET_CODE' and actor_role='DONOR' and item.donor_id=actor_id then
    null;
  elsif $2='COLLECT_SELF' and actor_role='RECEIVER' and claim.receiver_id=actor_id then
    null;
  else
    raise exception 'You cannot make this change' using errcode='42501';
  end if;

  if claim.status is distinct from 'APPROVED' or item.status is distinct from 'RESERVED'
     or (track.id is not null and coalesce(track.pickup_status,'') not in ('EN_ROUTE','CANCELLED'))
     or track.otp_consumed_at is not null then
    raise exception 'This pickup is no longer eligible for recovery' using errcode='22023';
  end if;
  at_time:=clock_timestamp();

  if $2='COLLECT_SELF' then
    if claim.pickup_mode is distinct from 'RUNNER' or claim.runner_id is not null
      or (track.id is not null and track.pickup_status is distinct from 'CANCELLED')
      or item.expiry_time is null or item.expiry_time<=at_time at time zone 'UTC'
      or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=item.id and s.pickup_end<=at_time) then
      raise exception 'You can only switch an open request before a courier accepts it' using errcode='22023';
    end if;
    update public.donation_requests set pickup_mode='SELF',dropoff_address=null where id=claim.id;
    recipients:=array[item.donor_id];
    message_text:='The receiver will collect this food in person.';
  elsif $2='RESET_CODE' then
    if track.pickup_status is distinct from 'EN_ROUTE' or track.verification_attempts<5 or track.code_reset_at is not null
       or not mealshare_private.pickup_window_open(item.id,item.expiry_time,at_time) then
      raise exception 'A new code cannot be issued here' using errcode='22023';
    end if;
    code_bytes:=extensions.gen_random_bytes(4);
    code_value:=(get_byte(code_bytes,0)::bigint*16777216+get_byte(code_bytes,1)::bigint*65536+get_byte(code_bytes,2)::bigint*256+get_byte(code_bytes,3)::bigint)%1000000;
    update public.pickup_tracking
      set verification_code=lpad(code_value::text,6,'0'), otp_expires_at=at_time+interval '30 minutes',
          verification_attempts=0,code_reset_at=at_time where id=track.id;
    recipients:=array[track.otp_holder_id];
    message_text:='The donor issued a new handover code. Open your pickup to see it.';
  else
    if $2='UNASSIGN' and (claim.pickup_mode is distinct from 'RUNNER' or track.pickup_status is distinct from 'EN_ROUTE') then
      raise exception 'Only an active courier pickup can be left' using errcode='22023';
    end if;
    update public.pickup_tracking set pickup_status='CANCELLED',verification_code=null,otp_holder_id=null,
      otp_expires_at=null,receiver_latitude=null,receiver_longitude=null,last_location_update=null
      where id=track.id and pickup_status='EN_ROUTE';
    recipients:=array[item.donor_id,claim.receiver_id,claim.runner_id];
    if $2='UNASSIGN' then
      update public.donation_requests set runner_id=null where id=claim.id;
      message_text:='The courier left the pickup. Another courier can accept while the pickup window is open.';
    else
      update public.donation_requests set status='CANCELLED',dropoff_address=null where id=claim.id;
      update public.donations set status=case
        when expiry_time is null or expiry_time<=at_time at time zone 'UTC'
          or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=item.id and s.pickup_end<=at_time)
        then 'EXPIRED' else 'AVAILABLE' end,updated_at=at_time at time zone 'UTC' where id=item.id;
      message_text:='The reservation was released before handover.';
    end if;
  end if;

  insert into public.notifications(user_id,title,message,type,is_read,created_at)
    select distinct id,'Pickup update',message_text,'PICKUP_RECOVERY',false,at_time at time zone 'UTC'
    from unnest(recipients) ids(id) where id is not null and id<>actor_id;
end $$;

create or replace function public.mealshare_recover_pickup(claim_id bigint, action text)
returns void language sql set search_path=pg_catalog as $$
  select mealshare_private.recover_pickup($1,$2);
$$;
revoke all on function mealshare_private.recover_pickup(bigint,text),public.mealshare_recover_pickup(bigint,text) from public;
grant execute on function mealshare_private.recover_pickup(bigint,text),public.mealshare_recover_pickup(bigint,text) to anon,authenticated;

alter table public.donation_requests add column if not exists dropoff_address text;
alter table public.reports add column if not exists donation_request_id bigint references public.donation_requests(id);

create or replace function mealshare_private.request_courier(donation_id bigint, dropoff_address text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare address_value text:=btrim($2);
begin
  if address_value is null or length(address_value) not between 1 and 250 then
    raise exception 'Enter a drop-off address of up to 250 characters' using errcode='22023';
  end if;
  -- This acquires the donation lock and checks the current receiver and listing.
  perform mealshare_private.claim_for_pickup($1,'RUNNER');
  update public.donation_requests dr set dropoff_address=address_value
    from mealshare_private.identity_links l
    where l.auth_user_id=mealshare_private.current_identity_id() and dr.receiver_id=l.profile_id
      and dr.donation_id=$1 and dr.status='PENDING';
end $$;

create or replace function mealshare_private.report_request_incident(claim_id bigint, reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor_id bigint; item_id bigint; clean_reason text:=btrim($2);
begin
  select p.id into actor_id
  from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
  where l.auth_user_id=mealshare_private.current_identity_id()
    and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if clean_reason is null or length(clean_reason) not between 10 and 250 then
    raise exception 'Give a reason between 10 and 250 characters' using errcode='22023';
  end if;
  select d.id into item_id from public.donation_requests dr join public.donations d on d.id=dr.donation_id
    where dr.id=$1 and actor_id in (d.donor_id,dr.receiver_id,dr.runner_id);
  if item_id is null then raise exception 'Request not found' using errcode='42501'; end if;
  insert into public.reports(donation_id,donation_request_id,reported_by,reason,status,created_at)
    values(item_id,$1,actor_id,clean_reason,'OPEN',now() at time zone 'UTC');
end $$;

create or replace function public.mealshare_request_courier(donation_id bigint, dropoff_address text)
returns void language sql set search_path=pg_catalog as $$
  select mealshare_private.request_courier($1,$2);
$$;
create or replace function public.mealshare_report_request_incident(claim_id bigint, reason text)
returns void language sql set search_path=pg_catalog as $$
  select mealshare_private.report_request_incident($1,$2);
$$;
revoke all on function mealshare_private.request_courier(bigint,text),public.mealshare_request_courier(bigint,text),
  mealshare_private.report_request_incident(bigint,text),public.mealshare_report_request_incident(bigint,text) from public;
grant execute on function mealshare_private.request_courier(bigint,text),public.mealshare_request_courier(bigint,text),
  mealshare_private.report_request_incident(bigint,text),public.mealshare_report_request_incident(bigint,text) to anon,authenticated;

CREATE OR REPLACE FUNCTION mealshare_private.cancel_donation(donation_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor_id bigint; donation public.donations%ROWTYPE; action_at timestamp:=now() AT TIME ZONE 'UTC';
BEGIN
 SELECT p.id INTO actor_id FROM mealshare_private.identity_links l JOIN public.profiles p ON p.id=l.profile_id JOIN public.roles r ON r.id=p.role_id
 WHERE l.auth_user_id=mealshare_private.current_identity_id() AND r.role_name='DONOR' AND p.is_active IS DISTINCT FROM FALSE AND p.account_locked IS DISTINCT FROM TRUE;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'An active donor account is required' USING ERRCODE='42501'; END IF;
 SELECT d.* INTO donation FROM public.donations d WHERE d.id=$1 FOR UPDATE;
 IF NOT FOUND OR donation.donor_id IS DISTINCT FROM actor_id THEN RAISE EXCEPTION 'Donation not found' USING ERRCODE='42501'; END IF;
 IF donation.status IS DISTINCT FROM 'AVAILABLE' THEN RAISE EXCEPTION 'Only available donations can be cancelled' USING ERRCODE='22023'; END IF;
 INSERT INTO public.notifications(user_id,title,message,type,is_read,created_at)
 SELECT dr.receiver_id,'Food listing cancelled','The donor cancelled a listing you requested.','CLAIM_REJECTED',false,action_at FROM public.donation_requests dr WHERE dr.donation_id=donation.id AND dr.status='PENDING';
 UPDATE public.donation_requests SET status='REJECTED',dropoff_address=null,rejected_at=action_at WHERE donation_id=donation.id AND status='PENDING';
 UPDATE public.donations SET status='CANCELLED',updated_at=action_at WHERE id=donation.id;
END;$function$;

CREATE OR REPLACE FUNCTION mealshare_private.remove_reported_listing(report_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare actor bigint; item bigint; item_status text;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='ADMIN' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active administrator account is required' using errcode='42501'; end if;
  select r.donation_id into item from public.reports r where r.id=$1 and r.status='OPEN';
  if item is null then raise exception 'Open report not found' using errcode='22023'; end if;
  select d.status into item_status from public.donations d where d.id=item for update;
  if coalesce(item_status,'') not in ('AVAILABLE','RESERVED') then
    raise exception 'Only listings before handover can be removed' using errcode='22023';
  end if;
  if exists(select 1 from public.pickup_tracking t join public.donation_requests dr on dr.id=t.donation_request_id
    where dr.donation_id=item and t.pickup_status in ('COLLECTED','VERIFIED','DELIVERED')) then
    raise exception 'The food has already been collected' using errcode='22023';
  end if;
  perform 1 from public.reports r where r.id=$1 and r.status='OPEN' for update;
  if not found then raise exception 'Open report not found' using errcode='22023'; end if;
  insert into public.notifications(user_id,title,message,type,is_read,created_at) select dr.receiver_id,'Food listing unavailable','A listing you requested is no longer available.','CLAIM_REJECTED',false,now() at time zone 'UTC' from public.donation_requests dr where dr.donation_id=item and dr.status in ('PENDING','APPROVED');
  insert into public.notifications(user_id,title,message,type,is_read,created_at) select d.donor_id,'Listing removed','A food listing was removed following a safety report.','LISTING_REMOVED',false,now() at time zone 'UTC' from public.donations d where d.id=item;
  insert into public.notifications(user_id,title,message,type,is_read,created_at)
    select distinct dr.runner_id,'Pickup cancelled','A pickup was stopped following a safety report.','LISTING_REMOVED',false,now() at time zone 'UTC'
    from public.donation_requests dr where dr.donation_id=item and dr.status='APPROVED' and dr.runner_id is not null;
  update public.pickup_tracking t set pickup_status='CANCELLED',verification_code=null,otp_holder_id=null,
    otp_expires_at=null,receiver_latitude=null,receiver_longitude=null,last_location_update=null
    from public.donation_requests dr where dr.donation_id=item and dr.id=t.donation_request_id and t.pickup_status='EN_ROUTE';
  update public.donation_requests set status=case when status='PENDING' then 'REJECTED' else 'CANCELLED' end,
    dropoff_address=null,rejected_at=now() at time zone 'UTC' where donation_id=item and status in ('PENDING','APPROVED');
  update public.donations set status='CANCELLED',updated_at=now() at time zone 'UTC' where id=item;
  update public.reports set status='RESOLVED' where donation_id=item and status='OPEN';
  insert into public.audit_logs(user_id,action,description,created_at) values(actor,'REPORTED_LISTING_REMOVED','Removed reported listing '||item::text,now() at time zone 'UTC');
end $function$;

-- Run this worker repeatedly from an authorized scheduler after staging validation.
-- A missed delivery remains COLLECTED pending a participant confirmation or review.
create or replace function mealshare_private.expire_uncollected_food()
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare
  item_id bigint; processed integer:=0; at_time timestamptz:=statement_timestamp();
begin
  for item_id in
    select d.id from public.donations d
    where d.status in ('AVAILABLE','RESERVED') and
      (d.expiry_time is null or d.expiry_time<=at_time at time zone 'UTC'
        or exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=d.id and s.pickup_end<=at_time))
      and not exists(select 1 from public.donation_requests dr join public.pickup_tracking t on t.donation_request_id=dr.id
        where dr.donation_id=d.id and t.pickup_status in ('COLLECTED','VERIFIED','DELIVERED'))
    order by d.id limit 100 for update of d skip locked
  loop
    insert into public.notifications(user_id,title,message,type,is_read,created_at)
      select distinct actor_id,'Pickup window closed','This food is past its pickup deadline.','PICKUP_EXPIRED',false,at_time at time zone 'UTC'
      from public.donation_requests dr cross join lateral unnest(array[dr.receiver_id,dr.runner_id]) actors(actor_id)
      where dr.donation_id=item_id and dr.status in ('PENDING','APPROVED') and actor_id is not null;
    update public.pickup_tracking t set pickup_status='CANCELLED',verification_code=null,otp_holder_id=null,otp_expires_at=null,
      receiver_latitude=null,receiver_longitude=null,last_location_update=null
      from public.donation_requests dr where dr.donation_id=item_id and dr.id=t.donation_request_id and t.pickup_status='EN_ROUTE';
    update public.donation_requests set status='CANCELLED',dropoff_address=null where donation_id=item_id and status in ('PENDING','APPROVED');
    update public.donations set status='EXPIRED',updated_at=at_time at time zone 'UTC' where id=item_id;
    processed:=processed+1;
  end loop;

  update public.pickup_tracking set receiver_latitude=null,receiver_longitude=null,last_location_update=null
    where last_location_update<=at_time-interval '2 minutes';
  return processed;
end $$;

create or replace function public.mealshare_expire_uncollected_food()
returns integer language sql set search_path=pg_catalog as $$
  select mealshare_private.expire_uncollected_food();
$$;
revoke all on function mealshare_private.expire_uncollected_food(),public.mealshare_expire_uncollected_food() from public,anon,authenticated;
grant execute on function mealshare_private.expire_uncollected_food(),public.mealshare_expire_uncollected_food() to service_role;
grant usage on schema mealshare_private to service_role;

CREATE OR REPLACE FUNCTION mealshare_private.confirm_delivery(tracking_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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
  update public.donation_requests set status='COMPLETED',dropoff_address=null,completed_at=now() at time zone 'UTC' where id=claim.id;
  if claim.runner_id is not null then insert into public.notifications(user_id,title,message,type,is_read,created_at) values(claim.runner_id,'Delivery confirmed','The receiver confirmed the food delivery.','DELIVERY_CONFIRMED',false,now() at time zone 'UTC'); end if;
end $function$;

create or replace function mealshare_private.donation_for_edit(donation_id bigint)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
  select jsonb_build_object(
    'title',d.title,'description',coalesce(s.base_description,d.description),'expiry_time',d.expiry_time at time zone 'UTC',
    'safety',case when s.donation_id is not null then jsonb_build_object(
      'food_type',s.food_type,'prepared_at',s.prepared_at,'allergens',s.allergens,'storage_instructions',s.storage_instructions,
      'pickup_start',s.pickup_start,'pickup_end',s.pickup_end,'time_zone',s.time_zone
    ) end
  ) into result
  from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
  join public.donations d on d.donor_id=p.id left join mealshare_private.listing_safety_details s on s.donation_id=d.id
  where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR'
    and p.is_active is distinct from false and p.account_locked is distinct from true and d.id=$1 and d.status='AVAILABLE'
    and not exists(select 1 from public.donation_requests dr where dr.donation_id=d.id and dr.status in ('PENDING','APPROVED'));
  if result is null then raise exception 'Only available listings without active requests can be edited' using errcode='22023'; end if;
  return result;
end $$;

create or replace function mealshare_private.edit_donation(donation_id bigint, details jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor_id bigint; item public.donations%rowtype;
  title_value text:=btrim(details->>'title'); body text:=btrim(details->>'description');
  expiry_value timestamptz:=(details->>'expiry_time')::timestamptz;
  prepared_value timestamptz; starts_at timestamptz; ends_at timestamptz;
  food_value text; allergens_value text; storage_value text; zone_value text;
  public_description text; at_time timestamptz;
begin
  select p.id into actor_id
  from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id
  where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR'
    and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor_id is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  select d.* into item from public.donations d where d.id=$1 for update;
  if not found or item.donor_id<>actor_id then raise exception 'Listing not found' using errcode='42501'; end if;
  if item.status is distinct from 'AVAILABLE' or exists(select 1 from public.donation_requests dr where dr.donation_id=item.id and dr.status in ('PENDING','APPROVED')) then
    raise exception 'Only available listings without active requests can be edited' using errcode='22023';
  end if;
  at_time:=clock_timestamp();
  if coalesce(length(title_value),0) not between 1 and 160 or coalesce(length(body),0) not between 1 and 5000
    or expiry_value is null or expiry_value<=at_time then
    raise exception 'Invalid listing details' using errcode='22023';
  end if;

  public_description:=body;
  if exists(select 1 from mealshare_private.listing_safety_details s where s.donation_id=item.id) then
    food_value:=details->>'food_type';
    prepared_value:=nullif(details->>'prepared_at','')::timestamptz;
    allergens_value:=btrim(details->>'allergens');
    storage_value:=btrim(details->>'storage_instructions');
    starts_at:=(details->>'pickup_start')::timestamptz;
    ends_at:=(details->>'pickup_end')::timestamptz;
    zone_value:=details->>'time_zone';
    if coalesce(food_value,'') not in ('Prepared','Packaged','Fresh produce','Other')
      or coalesce(length(allergens_value),0) not between 1 and 1000 or coalesce(length(storage_value),0) not between 1 and 500
      or coalesce(length(zone_value),0) not between 1 and 100 or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=zone_value)
      or starts_at is null or ends_at is null or starts_at>=ends_at or ends_at<=at_time or ends_at>expiry_value
      or prepared_value>at_time then raise exception 'Provide valid food safety and pickup information' using errcode='22023';
    end if;
    public_description:=mealshare_private.listing_description(body,food_value,prepared_value,allergens_value,storage_value,starts_at,ends_at,zone_value);
    if length(public_description)>5000 then raise exception 'Food details must be 5,000 characters or fewer in total' using errcode='22023'; end if;
    update mealshare_private.listing_safety_details
      set base_description=body,food_type=food_value,prepared_at=prepared_value,allergens=allergens_value,
        storage_instructions=storage_value,pickup_start=starts_at,pickup_end=ends_at,time_zone=zone_value
      where listing_safety_details.donation_id=item.id;
  end if;

  update public.donations set title=title_value,description=public_description,
    expiry_time=expiry_value at time zone 'UTC',updated_at=at_time at time zone 'UTC' where id=item.id;
end $$;
