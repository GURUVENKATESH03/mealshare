create or replace function mealshare_private.rate_completed_claim(claim_id bigint, score integer, review_text text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor bigint; item record; clean_review text:=nullif(btrim($3),'');
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='RECEIVER' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active receiver account is required' using errcode='42501'; end if;
  if $2 is null or $2 not between 1 and 5 or length(clean_review)>1000 then raise exception 'Invalid feedback' using errcode='22023'; end if;
  select dr.id,d.donor_id into item from public.donation_requests dr join public.donations d on d.id=dr.donation_id where dr.id=$1 and dr.receiver_id=actor and dr.status='COMPLETED';
  if not found then raise exception 'Completed request not found' using errcode='42501'; end if;
  insert into public.ratings(donation_request_id,donor_id,receiver_id,rating,review,created_at) values(item.id,item.donor_id,actor,$2,clean_review,now() at time zone 'UTC') on conflict (donation_request_id) do update set rating=excluded.rating,review=excluded.review;
end $$;
revoke all on function mealshare_private.rate_completed_claim(bigint,integer,text) from public;
grant execute on function mealshare_private.rate_completed_claim(bigint,integer,text) to anon,authenticated;
create or replace function public.mealshare_rate_completed_claim(claim_id bigint,score integer,review_text text) returns void language sql set search_path=pg_catalog as $$ select mealshare_private.rate_completed_claim($1,$2,$3) $$;
revoke all on function public.mealshare_rate_completed_claim(bigint,integer,text) from public;
grant execute on function public.mealshare_rate_completed_claim(bigint,integer,text) to anon,authenticated;

create or replace function mealshare_private.donor_feedback() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor bigint; result jsonb;
begin
  select p.id into actor from mealshare_private.identity_links l join public.profiles p on p.id=l.profile_id join public.roles r on r.id=p.role_id where l.auth_user_id=mealshare_private.current_identity_id() and r.role_name='DONOR' and p.is_active is distinct from false and p.account_locked is distinct from true;
  if actor is null then raise exception 'An active donor account is required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'title',q.title,'rating',q.rating,'review',q.review,'created_at',q.created_at at time zone 'UTC') order by q.created_at desc),'[]'::jsonb) into result from (select rt.id,d.title,rt.rating,rt.review,rt.created_at from public.ratings rt join public.donation_requests dr on dr.id=rt.donation_request_id join public.donations d on d.id=dr.donation_id where rt.donor_id=actor order by rt.created_at desc limit 100) q;
  return result;
end $$;
revoke all on function mealshare_private.donor_feedback() from public;
grant execute on function mealshare_private.donor_feedback() to anon,authenticated;
create or replace function public.mealshare_donor_feedback() returns jsonb language sql stable set search_path=pg_catalog as $$ select mealshare_private.donor_feedback() $$;
revoke all on function public.mealshare_donor_feedback() from public;
grant execute on function public.mealshare_donor_feedback() to anon,authenticated;
