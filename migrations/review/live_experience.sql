-- Additive live-experience feature; requires the existing MealShare hosted schema.
-- Existing RPCs and business transitions are retained.
create function mealshare_private.live_actor() returns bigint
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint;
begin
 select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id
 where l.auth_user_id=mealshare_private.current_identity_id() and p.is_active is distinct from false and p.account_locked is distinct from true;
 if actor is null then raise exception 'An active account is required' using errcode='42501'; end if;
 return actor;
end $$;
revoke all on function mealshare_private.live_actor() from public;
grant execute on function mealshare_private.live_actor() to anon,authenticated;

create table public.mealshare_live_signals (
 topic text not null check(topic in ('listings','activity','messages','notifications','preferences')),
 recipient bigint not null, version bigint not null default 1,
 primary key(topic,recipient)
);
alter table public.mealshare_live_signals enable row level security;
revoke all on public.mealshare_live_signals from public,anon,authenticated;
grant select on public.mealshare_live_signals to anon,authenticated;
create policy live_signal_reader on public.mealshare_live_signals for select to anon,authenticated
 using (recipient=(select mealshare_private.live_actor()) or (recipient=0 and topic='listings' and (select mealshare_private.live_actor()) is not null));
alter publication supabase_realtime add table public.mealshare_live_signals;

create table mealshare_private.discovery_preferences (
 profile_id bigint primary key references public.profiles(id) on delete cascade,
 vegetarian boolean not null default false, nut_free boolean not null default false,
 radius_km integer not null default 15 check(radius_km in (3,5,10,15,25)),
 alerts boolean not null default false, latitude double precision, longitude double precision,
 check(latitude between -90 and 90), check(longitude between -180 and 180),
 check(not alerts or (latitude is not null and longitude is not null))
);
create table mealshare_private.food_disclosures (
 donation_id bigint primary key references public.donations(id) on delete cascade,
 vegetarian boolean, nut_free boolean
);
create table mealshare_private.message_reads (
 profile_id bigint references public.profiles(id) on delete cascade,
 claim_id bigint references public.donation_requests(id) on delete cascade,
 last_message_id bigint not null default 0, primary key(profile_id,claim_id)
);
create table mealshare_private.pickup_arrivals (
 tracking_id bigint primary key references public.pickup_tracking(id) on delete cascade,
 arrived_at timestamptz not null default now()
);
alter table mealshare_private.discovery_preferences enable row level security;
alter table mealshare_private.food_disclosures enable row level security;
alter table mealshare_private.message_reads enable row level security;
alter table mealshare_private.pickup_arrivals enable row level security;
revoke all on mealshare_private.discovery_preferences,mealshare_private.food_disclosures,mealshare_private.message_reads,mealshare_private.pickup_arrivals from public,anon,authenticated;

create function mealshare_private.signal_live(topic_value text, recipient_value bigint) returns void
language sql security definer set search_path=pg_catalog as $$
 insert into public.mealshare_live_signals(topic,recipient) values($1,$2)
 on conflict(topic,recipient) do update set version=public.mealshare_live_signals.version+1;
$$;
revoke all on function mealshare_private.signal_live(text,bigint) from public;

create function mealshare_private.get_discovery_preferences() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor(); result jsonb;
begin
 select to_jsonb(p)-'profile_id' into result from mealshare_private.discovery_preferences p where p.profile_id=actor;
 return coalesce(result,'{"vegetarian":false,"nut_free":false,"radius_km":15,"alerts":false,"latitude":null,"longitude":null}'::jsonb);
end $$;
create function mealshare_private.save_discovery_preferences(details jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor();
begin
 if not exists(select 1 from public.profiles p join public.roles r on r.id=p.role_id where p.id=actor and r.role_name='RECEIVER') then raise exception 'Receiver account required' using errcode='42501'; end if;
 if jsonb_typeof(details->'vegetarian') is distinct from 'boolean' or jsonb_typeof(details->'nut_free') is distinct from 'boolean' or jsonb_typeof(details->'alerts') is distinct from 'boolean' then raise exception 'Invalid preferences' using errcode='22023'; end if;
 insert into mealshare_private.discovery_preferences(profile_id,vegetarian,nut_free,radius_km,alerts,latitude,longitude)
 values(actor,(details->>'vegetarian')::boolean,(details->>'nut_free')::boolean,(details->>'radius_km')::integer,(details->>'alerts')::boolean,(details->>'latitude')::float8,(details->>'longitude')::float8)
 on conflict(profile_id) do update set vegetarian=excluded.vegetarian,nut_free=excluded.nut_free,radius_km=excluded.radius_km,alerts=excluded.alerts,latitude=excluded.latitude,longitude=excluded.longitude;
 perform mealshare_private.signal_live('preferences',actor);
end $$;

create function mealshare_private.notify_matching_food(donation_value bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into public.notifications(user_id,title,message,type,is_read,created_at,link)
 select pref.profile_id,'Food nearby',d.title||' matches your discovery preferences. Check donor details before collecting.','FOOD_NEARBY',false,now() at time zone 'UTC','#discover'
 from mealshare_private.discovery_preferences pref
 join public.profiles p on p.id=pref.profile_id and p.is_active is distinct from false and p.account_locked is distinct from true
 join public.roles r on r.id=p.role_id and r.role_name='RECEIVER'
 join public.donations d on d.id=$1
 left join mealshare_private.food_disclosures f on f.donation_id=d.id
 where pref.alerts and d.donor_id<>pref.profile_id and d.status='AVAILABLE' and d.expiry_time>now() at time zone 'UTC'
 and (not pref.vegetarian or f.vegetarian is true) and (not pref.nut_free or f.nut_free is true)
 and d.latitude between -90 and 90 and d.longitude between -180 and 180
 and 6371*2*asin(sqrt(least(1.0,power(sin(radians(d.latitude-pref.latitude)/2),2)+cos(radians(pref.latitude))*cos(radians(d.latitude))*power(sin(radians(d.longitude-pref.longitude)/2),2))))<=pref.radius_km;
end $$;
revoke all on function mealshare_private.notify_matching_food(bigint) from public;

create function mealshare_private.live_listings() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform mealshare_private.live_actor();
 select coalesce(jsonb_agg(item || jsonb_build_object('vegetarian',f.vegetarian,'nut_free',f.nut_free)),'[]'::jsonb) into result
 from jsonb_array_elements(public.mealshare_list_available()) item left join mealshare_private.food_disclosures f on f.donation_id=(item->>'id')::bigint;
 return result;
end $$;
create function mealshare_private.publish_food(details jsonb) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare donation_value text;
begin
 perform mealshare_private.live_actor();
 if (details ? 'vegetarian' and jsonb_typeof(details->'vegetarian') not in ('boolean','null')) or (details ? 'nut_free' and jsonb_typeof(details->'nut_free') not in ('boolean','null')) then raise exception 'Invalid food declarations' using errcode='22023'; end if;
 -- Signal/alert once, after the original RPC and declarations commit atomically.
 perform set_config('mealshare.publishing_food','true',true);
 donation_value:=public.mealshare_create_donation(details);
 insert into mealshare_private.food_disclosures values(donation_value::bigint,(details->>'vegetarian')::boolean,(details->>'nut_free')::boolean);
 perform mealshare_private.signal_live('listings',0);
 perform mealshare_private.notify_matching_food(donation_value::bigint);
 perform set_config('mealshare.publishing_food','false',true);
 return donation_value;
end $$;

create function mealshare_private.inbox() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor(); result jsonb;
begin
 select coalesce(jsonb_agg(to_jsonb(q) order by q.last_message_at desc nulls last,q.claim_id desc),'[]'::jsonb) into result from (
 select dr.id::text claim_id,d.title,
 case when actor=d.donor_id then coalesce(receiver.full_name,'Receiver') when actor=dr.receiver_id then coalesce(donor.full_name,'Donor') else coalesce(donor.full_name,'Donor')||' / '||coalesce(receiver.full_name,'Receiver') end participant_name,
 last_message.message last_message,last_message.sent_at at time zone 'UTC' last_message_at,
 (select count(*)::int from public.messages m join public.conversations c on c.id=m.conversation_id where c.donation_id=d.id and c.receiver_id=dr.receiver_id and c.donor_id=d.donor_id and m.sender_id<>actor and m.id>coalesce(reads.last_message_id,0)) unread_count
 from public.donation_requests dr join public.donations d on d.id=dr.donation_id
 join public.profiles donor on donor.id=d.donor_id join public.profiles receiver on receiver.id=dr.receiver_id
 left join mealshare_private.message_reads reads on reads.profile_id=actor and reads.claim_id=dr.id
 left join lateral (select m.message,m.sent_at from public.messages m join public.conversations c on c.id=m.conversation_id where c.donation_id=d.id and c.receiver_id=dr.receiver_id and c.donor_id=d.donor_id order by m.id desc limit 1) last_message on true
 where actor in (d.donor_id,dr.receiver_id,dr.runner_id) order by dr.id desc limit 200
 ) q;
 return result;
end $$;
create function mealshare_private.mark_chat_read(claim_value bigint, last_message_value bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor(); highest bigint;
begin
 perform mealshare_private.claim_messages(claim_value); -- existing participant authorization
 select coalesce(max(m.id),0) into highest from public.donation_requests dr join public.donations d on d.id=dr.donation_id join public.conversations c on c.donation_id=d.id and c.donor_id=d.donor_id and c.receiver_id=dr.receiver_id join public.messages m on m.conversation_id=c.id where dr.id=$1;
 if $2<0 or $2>highest then raise exception 'Invalid read marker' using errcode='22023'; end if;
 insert into mealshare_private.message_reads values(actor,$1,$2) on conflict(profile_id,claim_id) do update set last_message_id=excluded.last_message_id where mealshare_private.message_reads.last_message_id<excluded.last_message_id;
 if found then perform mealshare_private.signal_live('messages',actor); end if;
end $$;

create function mealshare_private.live_pickups() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform mealshare_private.live_actor();
 select coalesce(jsonb_agg(item||jsonb_build_object('pickup_latitude',d.latitude,'pickup_longitude',d.longitude,'arrived_at',a.arrived_at,'can_clear_location',coalesce((item->>'can_share_location')::boolean,false))),'[]'::jsonb) into result
 from jsonb_array_elements(mealshare_private.my_pickups()) item
 join public.donation_requests dr on dr.id=(item->>'claim_id')::bigint join public.donations d on d.id=dr.donation_id
 left join mealshare_private.pickup_arrivals a on a.tracking_id=(item->>'id')::bigint;
 return result;
end $$;
create function mealshare_private.live_claims() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform mealshare_private.live_actor();
 select coalesce(jsonb_agg(item||jsonb_build_object('pickup_status',pt.pickup_status)),'[]'::jsonb) into result
 from jsonb_array_elements(mealshare_private.my_claims()) item
 left join lateral (select p.pickup_status from public.pickup_tracking p where p.donation_request_id=(item->>'id')::bigint order by p.id desc limit 1) pt on true;
 return result;
end $$;
create function mealshare_private.arrive_pickup(tracking_value bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint:=mealshare_private.live_actor(); donor bigint;
begin
 select d.donor_id into donor from public.pickup_tracking pt join public.donation_requests dr on dr.id=pt.donation_request_id join public.donations d on d.id=dr.donation_id where pt.id=$1 and pt.otp_holder_id=actor and pt.pickup_status='EN_ROUTE' for update of pt;
 if donor is null then raise exception 'Active pickup holder required' using errcode='42501'; end if;
 insert into mealshare_private.pickup_arrivals(tracking_id) values($1) on conflict do nothing;
 if found then
 insert into public.notifications(user_id,title,message,type,is_read,created_at) values(donor,'Arrived at pickup','The person collecting the food has arrived.','PICKUP_ARRIVED',false,now() at time zone 'UTC');
 perform mealshare_private.signal_live('activity',actor);
 perform mealshare_private.signal_live('activity',donor);
 end if;
end $$;

create function mealshare_private.live_change() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare row_value jsonb:=to_jsonb(new); recipient_value bigint; claim_value bigint; donor_value bigint;
begin
 if tg_table_name='donations' then
 if tg_op='UPDATE' and (new.description is distinct from old.description or new.title is distinct from old.title) then
 update mealshare_private.food_disclosures set vegetarian=null,nut_free=null where donation_id=new.id;
 end if;
 if coalesce(current_setting('mealshare.publishing_food',true),'false')<>'true' then
 perform mealshare_private.signal_live('listings',0);
 if tg_op='INSERT' then perform mealshare_private.notify_matching_food(new.id); end if;
 end if;
 elsif tg_table_name='notifications' then perform mealshare_private.signal_live('notifications',(row_value->>'user_id')::bigint);
 elsif tg_table_name='messages' then
 select dr.id,d.donor_id into claim_value,donor_value from public.conversations c join public.donations d on d.id=c.donation_id join public.donation_requests dr on dr.donation_id=d.id and dr.receiver_id=c.receiver_id where c.id=(row_value->>'conversation_id')::bigint order by dr.id desc limit 1;
 for recipient_value in select distinct actor from public.donation_requests dr join public.donations d on d.id=dr.donation_id cross join lateral unnest(array[d.donor_id,dr.receiver_id,dr.runner_id]) actor where dr.id=claim_value and actor is not null order by actor loop
 perform mealshare_private.signal_live('messages',recipient_value);
 if tg_op='INSERT' and recipient_value<>(row_value->>'sender_id')::bigint then
 insert into public.notifications(user_id,title,message,type,is_read,created_at) values(recipient_value,'New message','You have a new coordination message.','CHAT_MESSAGE',false,now() at time zone 'UTC');
 end if;
 end loop;
 else
 claim_value:=case when tg_table_name='donation_requests' then (row_value->>'id')::bigint else (row_value->>'donation_request_id')::bigint end;
 for recipient_value in select distinct actor from public.donation_requests dr join public.donations d on d.id=dr.donation_id cross join lateral unnest(array[d.donor_id,dr.receiver_id,dr.runner_id]) actor where dr.id=claim_value and actor is not null order by actor loop
 perform mealshare_private.signal_live('activity',recipient_value);
 end loop;
 -- Unassigned courier jobs must appear for all active couriers, without exposing details.
 if tg_table_name='donation_requests' then
 if tg_op='UPDATE' and old.runner_id is not null and old.runner_id is distinct from new.runner_id then perform mealshare_private.signal_live('activity',old.runner_id); end if;
 for recipient_value in select p.id from public.profiles p join public.roles r on r.id=p.role_id where r.role_name='RUNNER' and p.is_active is distinct from false and p.account_locked is distinct from true loop perform mealshare_private.signal_live('activity',recipient_value); end loop;
 end if;
 end if;
 return new;
end $$;
revoke all on function mealshare_private.live_change() from public;
create trigger mealshare_live_donations after insert or update on public.donations for each row execute function mealshare_private.live_change();
create trigger mealshare_live_requests after insert or update on public.donation_requests for each row execute function mealshare_private.live_change();
create trigger mealshare_live_pickups after insert or update on public.pickup_tracking for each row execute function mealshare_private.live_change();
create trigger mealshare_live_messages after insert on public.messages for each row execute function mealshare_private.live_change();
create trigger mealshare_live_notifications after insert or update on public.notifications for each row execute function mealshare_private.live_change();

-- Narrow invoker wrappers; privileged implementation stays in the private schema.
create function public.mealshare_discovery_preferences() returns jsonb language sql stable set search_path=pg_catalog as $$select mealshare_private.get_discovery_preferences()$$;
create function public.mealshare_save_discovery_preferences(details jsonb) returns void language sql set search_path=pg_catalog as $$select mealshare_private.save_discovery_preferences($1)$$;
create function public.mealshare_live_listings() returns jsonb language sql stable set search_path=pg_catalog as $$select mealshare_private.live_listings()$$;
create function public.mealshare_publish_food(details jsonb) returns text language sql set search_path=pg_catalog as $$select mealshare_private.publish_food($1)$$;
create function public.mealshare_inbox() returns jsonb language sql stable set search_path=pg_catalog as $$select mealshare_private.inbox()$$;
create function public.mealshare_mark_chat_read(claim_value bigint,last_message_value bigint) returns void language sql set search_path=pg_catalog as $$select mealshare_private.mark_chat_read($1,$2)$$;
create function public.mealshare_live_pickups() returns jsonb language sql stable set search_path=pg_catalog as $$select mealshare_private.live_pickups()$$;
create function public.mealshare_arrive_pickup(tracking_value bigint) returns void language sql set search_path=pg_catalog as $$select mealshare_private.arrive_pickup($1)$$;
create function public.mealshare_live_claims() returns jsonb language sql stable set search_path=pg_catalog as $$select mealshare_private.live_claims()$$;
revoke all on function mealshare_private.live_claims(),public.mealshare_live_claims() from public;
grant execute on function mealshare_private.live_claims(),public.mealshare_live_claims() to anon,authenticated;

revoke all on function mealshare_private.get_discovery_preferences(),mealshare_private.save_discovery_preferences(jsonb),mealshare_private.live_listings(),mealshare_private.publish_food(jsonb),mealshare_private.inbox(),mealshare_private.mark_chat_read(bigint,bigint),mealshare_private.live_pickups(),mealshare_private.arrive_pickup(bigint) from public;
grant execute on function mealshare_private.get_discovery_preferences(),mealshare_private.save_discovery_preferences(jsonb),mealshare_private.live_listings(),mealshare_private.publish_food(jsonb),mealshare_private.inbox(),mealshare_private.mark_chat_read(bigint,bigint),mealshare_private.live_pickups(),mealshare_private.arrive_pickup(bigint) to anon,authenticated;
revoke all on function public.mealshare_discovery_preferences(),public.mealshare_save_discovery_preferences(jsonb),public.mealshare_live_listings(),public.mealshare_publish_food(jsonb),public.mealshare_inbox(),public.mealshare_mark_chat_read(bigint,bigint),public.mealshare_live_pickups(),public.mealshare_arrive_pickup(bigint) from public;
grant execute on function public.mealshare_discovery_preferences(),public.mealshare_save_discovery_preferences(jsonb),public.mealshare_live_listings(),public.mealshare_publish_food(jsonb),public.mealshare_inbox(),public.mealshare_mark_chat_read(bigint,bigint),public.mealshare_live_pickups(),public.mealshare_arrive_pickup(bigint) to anon,authenticated;
