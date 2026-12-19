-- Serialize first requests across every API entry point, including legacy clients.
create function mealshare_private.acquire_food_request_lock() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.status in ('PENDING','APPROVED') then
   perform 1 from public.donations d where d.id=new.donation_id for update;
   if exists(select 1 from public.donation_requests dr where dr.donation_id=new.donation_id
     and (dr.status='APPROVED' or (dr.status='PENDING' and dr.receiver_id=new.receiver_id))) then
     raise exception 'This food already has an active request from you or an approved collector.' using errcode='23505';
   end if;
 end if;
 return new;
end $$;
revoke all on function mealshare_private.acquire_food_request_lock() from public;
create trigger mealshare_acquire_food_request before insert on public.donation_requests
 for each row execute function mealshare_private.acquire_food_request_lock();

create or replace function mealshare_private.live_listings() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform mealshare_private.live_actor();
 select coalesce(jsonb_agg(item || jsonb_build_object('vegetarian',f.vegetarian,'nut_free',f.nut_free)),'[]'::jsonb) into result
 from jsonb_array_elements(public.mealshare_list_available()) item
 left join mealshare_private.food_disclosures f on f.donation_id=(item->>'id')::bigint
 where not exists(select 1 from public.donation_requests dr where dr.donation_id=(item->>'id')::bigint and dr.status='APPROVED');
 return result;
end $$;
-- This update fires on first request, rejection/cancellation, and approval.
-- The payload still contains no listing, location, identity or handover data.
create function mealshare_private.signal_listing_requests() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform mealshare_private.signal_live('listings',0);
 return new;
end $$;
revoke all on function mealshare_private.signal_listing_requests() from public;
create trigger mealshare_live_request_listings after insert or update on public.donation_requests
 for each row execute function mealshare_private.signal_listing_requests();
