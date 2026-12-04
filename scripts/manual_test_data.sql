-- Explicitly requested manual-test data. These are not real offers of food.
-- The dedicated donor has no usable login and every listing is marked TEST.
do $$
declare
  donor bigint; receiver bigint; donor_role bigint; receiver_count integer; category_value bigint;
  bread bigint; produce bigint; meals bigint; pantry bigint; pending_item bigint; approved_item bigint; completed_item bigint;
  request_pending bigint; request_approved bigint; request_completed bigint; conversation bigint;
  lat double precision; lng double precision;
begin
  select count(*),min(p.id) into receiver_count,receiver from public.profiles p join public.roles r on r.id=p.role_id where r.role_name='RECEIVER' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if receiver_count<>1 then raise exception 'Expected exactly one active receiver for manual test data'; end if;
  select p.latitude,p.longitude into lat,lng from public.profiles p where p.id=receiver;
  lat:=coalesce(lat,12.9716); lng:=coalesce(lng,77.5946);
  select id into donor_role from public.roles where role_name='DONOR';
  select id into donor from public.profiles where email='mealshare-manual-test@example.invalid';
  if donor is null then
    insert into public.profiles(email,full_name,organization_name,password,role_id,is_active,is_verified,account_locked,created_at)
    values('mealshare-manual-test@example.invalid','TEST ONLY — No real food','TEST ONLY — Manual testing','!NO_LOGIN!',donor_role,true,false,false,now() at time zone 'UTC') returning id into donor;
  end if;
  if exists(select 1 from public.donations where donor_id=donor and title like '[TEST]%') then raise exception 'Manual-test listings already exist; no rows changed'; end if;
  select id into category_value from public.food_categories where category_name='Bakery & Bread';
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,category_id,created_at,updated_at)
    values(donor,'[TEST] Bakery selection','TEST DATA ONLY — no real food and no pickup. Use this listing to try search, saving, requesting and reporting.',6,'packs','Test area','TEST ONLY — no pickup',lat,lng,(now()+interval '7 days') at time zone 'UTC','AVAILABLE',category_value,now() at time zone 'UTC',now() at time zone 'UTC') returning id into bread;
  select id into category_value from public.food_categories where category_name='Fresh Produce';
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,category_id,created_at,updated_at)
    values(donor,'[TEST] Produce box','TEST DATA ONLY — no real food and no pickup. Use this listing to try the map and category filters.',4,'boxes','Test area','TEST ONLY — no pickup',lat+0.01,lng+0.01,(now()+interval '6 days') at time zone 'UTC','AVAILABLE',category_value,now() at time zone 'UTC',now() at time zone 'UTC') returning id into produce;
  select id into category_value from public.food_categories where category_name='Prepared Meals';
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,category_id,created_at,updated_at)
    values(donor,'[TEST] Prepared meals','TEST DATA ONLY — no real food and no pickup. Ingredients and allergens: test information only. Storage: test information only.',8,'portions','Test area','TEST ONLY — no pickup',lat+0.02,lng-0.01,(now()+interval '5 days') at time zone 'UTC','AVAILABLE',category_value,now() at time zone 'UTC',now() at time zone 'UTC') returning id into meals;
  select id into category_value from public.food_categories where category_name='Pantry & Canned';
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,category_id,created_at,updated_at)
    values(donor,'[TEST] Pantry items','TEST DATA ONLY — no real food and no pickup.',3,'boxes','Test area','TEST ONLY — no pickup',lat-0.01,lng,(now()+interval '4 days') at time zone 'UTC','AVAILABLE',category_value,now() at time zone 'UTC',now() at time zone 'UTC') returning id into pantry;
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,created_at,updated_at)
    values(donor,'[TEST] Pending request','TEST DATA ONLY — no real food and no pickup.',1,'box','Test area','TEST ONLY — no pickup',lat,lng,(now()+interval '7 days') at time zone 'UTC','AVAILABLE',now() at time zone 'UTC',now() at time zone 'UTC') returning id into pending_item;
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,created_at,updated_at)
    values(donor,'[TEST] Active pickup','TEST DATA ONLY — no real food and no pickup.',1,'box','Test area','TEST ONLY — no pickup',lat,lng,(now()+interval '7 days') at time zone 'UTC','RESERVED',now() at time zone 'UTC',now() at time zone 'UTC') returning id into approved_item;
  insert into public.donations(donor_id,title,description,quantity,quantity_unit,city,pickup_address,latitude,longitude,expiry_time,status,created_at,updated_at)
    values(donor,'[TEST] Completed pickup','TEST DATA ONLY — no real food and no pickup.',1,'box','Test area','TEST ONLY — no pickup',lat,lng,(now()+interval '7 days') at time zone 'UTC','PICKED_UP',now() at time zone 'UTC',now() at time zone 'UTC') returning id into completed_item;
  insert into public.donation_requests(donation_id,receiver_id,status,pickup_mode,requested_at) values(pending_item,receiver,'PENDING','SELF',now() at time zone 'UTC') returning id into request_pending;
  insert into public.donation_requests(donation_id,receiver_id,status,pickup_mode,requested_at,approved_at) values(approved_item,receiver,'APPROVED','SELF',now() at time zone 'UTC',now() at time zone 'UTC') returning id into request_approved;
  insert into public.donation_requests(donation_id,receiver_id,status,pickup_mode,requested_at,completed_at) values(completed_item,receiver,'COMPLETED','SELF',now() at time zone 'UTC',now() at time zone 'UTC') returning id into request_completed;
  insert into public.pickup_tracking(donation_request_id,pickup_status,pickup_person_name,verification_code,otp_holder_id,otp_expires_at,verification_attempts,created_at) values(request_approved,'EN_ROUTE','TEST ONLY','123456',receiver,now()+interval '7 days',0,now() at time zone 'UTC');
  insert into public.conversations(donation_id,donor_id,receiver_id,created_at) values(pending_item,donor,receiver,now() at time zone 'UTC') returning id into conversation;
  insert into public.messages(conversation_id,sender_id,message,sent_at,is_read) values(conversation,donor,'TEST MESSAGE: this is sample data, not a real food pickup.',now() at time zone 'UTC',false);
  insert into public.notifications(user_id,title,message,type,is_read,created_at) values(receiver,'[TEST] Manual testing','This sample notification is for testing only. No food is available.', 'TEST',false,now() at time zone 'UTC');
  insert into mealshare_private.saved_listings(profile_id,donation_id) values(receiver,bread) on conflict do nothing;
end $$;
