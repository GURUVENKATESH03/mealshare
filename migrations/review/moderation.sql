create or replace function mealshare_private.moderation_reports() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint; result jsonb;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='ADMIN' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active administrator account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'title',q.title,'reason',q.reason,'status',q.status,'created_at',q.created_at at time zone 'UTC') order by q.created_at desc),'[]'::jsonb) into result from (select r.id,d.title,r.reason,r.status,r.created_at from public.reports r join public.donations d on d.id=r.donation_id order by r.created_at desc limit 200) q;
  return result;
end $$;
create or replace function mealshare_private.resolve_report(report_id bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='ADMIN' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active administrator account is required' using errcode='42501'; end if;
  update public.reports set status='RESOLVED' where id=$1 and status='OPEN';
  if not found then raise exception 'Open report not found' using errcode='22023'; end if;
  insert into public.audit_logs(user_id,action,description,created_at) values(actor,'REPORT_RESOLVED','Resolved report '||$1::text,now() at time zone 'UTC');
end $$;
revoke all on function mealshare_private.moderation_reports(),mealshare_private.resolve_report(bigint) from public;
grant execute on function mealshare_private.moderation_reports(),mealshare_private.resolve_report(bigint) to anon,authenticated;
create or replace function public.mealshare_moderation_reports() returns jsonb language sql stable set search_path=pg_catalog as $$ select mealshare_private.moderation_reports() $$;
create or replace function public.mealshare_resolve_report(report_id bigint) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.resolve_report($1) $$;
revoke all on function public.mealshare_moderation_reports(),public.mealshare_resolve_report(bigint) from public;
grant execute on function public.mealshare_moderation_reports(),public.mealshare_resolve_report(bigint) to anon,authenticated;

create or replace function mealshare_private.remove_reported_listing(report_id bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint; item bigint; item_status text;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='ADMIN' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active administrator account is required' using errcode='42501'; end if;
  select r.donation_id into item from public.reports r where r.id=$1 and r.status='OPEN';
  if item is null then raise exception 'Open report not found' using errcode='22023'; end if;
  select d.status into item_status from public.donations d where d.id=item for update;
  if item_status is distinct from 'AVAILABLE' then raise exception 'Only available listings can be removed' using errcode='22023'; end if;
  perform 1 from public.reports r where r.id=$1 and r.status='OPEN' for update;
  if not found then raise exception 'Open report not found' using errcode='22023'; end if;
  insert into public.notifications(user_id,title,message,type,is_read,created_at) select dr.receiver_id,'Food listing unavailable','A listing you requested is no longer available.','CLAIM_REJECTED',false,now() at time zone 'UTC' from public.donation_requests dr where dr.donation_id=item and dr.status='PENDING';
  insert into public.notifications(user_id,title,message,type,is_read,created_at) select d.donor_id,'Listing removed','A food listing was removed following a safety report.','LISTING_REMOVED',false,now() at time zone 'UTC' from public.donations d where d.id=item;
  update public.donation_requests set status='REJECTED',rejected_at=now() at time zone 'UTC' where donation_id=item and status='PENDING';
  update public.donations set status='CANCELLED',updated_at=now() at time zone 'UTC' where id=item;
  update public.reports set status='RESOLVED' where donation_id=item and status='OPEN';
  insert into public.audit_logs(user_id,action,description,created_at) values(actor,'REPORTED_LISTING_REMOVED','Removed reported listing '||item::text,now() at time zone 'UTC');
end $$;
revoke all on function mealshare_private.remove_reported_listing(bigint) from public;
grant execute on function mealshare_private.remove_reported_listing(bigint) to anon,authenticated;
create or replace function public.mealshare_remove_reported_listing(report_id bigint) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.remove_reported_listing($1) $$;
revoke all on function public.mealshare_remove_reported_listing(bigint) from public;
grant execute on function public.mealshare_remove_reported_listing(bigint) to anon,authenticated;
