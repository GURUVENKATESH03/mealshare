import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Minimal isolated fixture for the candidate RPC, not a Supabase replacement.
async function makeDatabase() {
  const db = new PGlite();
  await db.exec(`
    create schema mealshare_private;
    create role anon; create role authenticated;
    create function public.mealshare_live_listings() returns jsonb language plpgsql as $$
      begin return public.mealshare_list_available(); end $$;
    create function mealshare_private.current_identity_id() returns text language sql stable as $$
      select nullif(current_setting('mealshare.test_identity', true), '')
    $$;
    create table public.profiles(id bigint primary key, full_name text, organization_name text, is_active boolean, account_locked boolean);
    create table mealshare_private.identity_links(auth_user_id text primary key, profile_id bigint references public.profiles(id));
    create table public.food_categories(id bigint primary key, category_name text);
    create table public.donations(id bigint primary key, donor_id bigint references public.profiles(id), title text, description text, category_id bigint references public.food_categories(id), quantity integer, quantity_unit text, city text, image_url text, latitude double precision, longitude double precision, expiry_time timestamp without time zone, status text);
    create table public.ratings(id bigint primary key, donor_id bigint references public.profiles(id), rating integer);
    create table mealshare_private.listing_safety_details(donation_id bigint primary key references public.donations(id), pickup_start timestamptz, pickup_end timestamptz, time_zone text);
    insert into public.profiles values (1, 'Receiver', null, true, false), (2, 'Donor', 'Pantry', true, false);
    insert into mealshare_private.identity_links values ('receiver', 1);
    insert into public.food_categories values (1, 'Produce');
    insert into public.donations values (1,2,'Food','Description',1,2,'boxes','Town',null,12.971623,77.594612,now() + interval '1 day','AVAILABLE');
  `);
  await db.exec(await readFile(new URL('../../scripts/coarse_listing_location.sql', import.meta.url), 'utf8'));
  return db;
}

test('discovery requires a mapped active account', async () => {
  const db = await makeDatabase();
  try {
    await assert.rejects(db.query('select mealshare_private.mealshare_list_available()'), /active MealShare account/);
    await db.exec("set mealshare.test_identity = 'receiver'; update public.profiles set account_locked=true where id=1");
    await assert.rejects(db.query('select mealshare_private.mealshare_list_available()'), /active MealShare account/);
  } finally { await db.close(); }
});

test('discovery returns coarse coordinates, never exact coordinates or pickup address', async () => {
  const db = await makeDatabase();
  try {
    await db.exec("set mealshare.test_identity = 'receiver'");
    const { rows } = await db.query<{ listings: Array<Record<string, unknown>> }>('select public.mealshare_discovery_v2() as listings');
    const [listing] = rows[0].listings;
    assert.equal(listing.supports_dropoff, false);
    assert.equal(listing.latitude, 12.97);
    assert.equal(listing.longitude, 77.59);
    assert.equal('pickup_address' in listing, false);
    assert.equal(listing.donor_name, 'Pantry');
    await db.exec("insert into mealshare_private.listing_safety_details values (1, now()-interval '2 hours', now()-interval '1 hour', 'UTC')");
    const closed = await db.query<{ listings: unknown[] }>('select public.mealshare_discovery_v2() as listings');
    assert.deepEqual(closed.rows[0].listings, []);
    await db.exec('delete from mealshare_private.listing_safety_details');
    await db.exec("update public.donations set expiry_time=now() - interval '1 second'");
    const expired = await db.query<{ listings: unknown[] }>('select public.mealshare_discovery_v2() as listings');
    assert.deepEqual(expired.rows[0].listings, []);
  } finally { await db.close(); }
});
