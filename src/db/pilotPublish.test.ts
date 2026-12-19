import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('pilot publication rolls back if an older server drops a declaration', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema mealshare_private;
      create role anon; create role authenticated;
      create table listings(id bigint generated always as identity);
      create table mealshare_private.listing_safety_details (
        donation_id bigint, food_type text, prepared_at timestamptz, allergens text,
        storage_instructions text, pickup_start timestamptz, pickup_end timestamptz,
        time_zone text, handling_acknowledged_at timestamptz
      );
      create table mealshare_private.food_disclosures(donation_id bigint, vegetarian boolean, nut_free boolean);
      create function mealshare_private.publish_food(details jsonb) returns text language plpgsql as $$
      declare new_id bigint;
      begin
        insert into public.listings default values returning id into new_id;
        insert into mealshare_private.listing_safety_details values (
          new_id, 'Packaged', null, 'Wheat', 'Keep dry', '2030-01-01 10:00Z', '2030-01-01 11:00Z', 'UTC', now()
        );
        insert into mealshare_private.food_disclosures values (new_id, null, null);
        return new_id::text;
      end $$;
    `);
    await db.exec(await readFile(new URL('../../migrations/review/pilot_contracts.sql', import.meta.url), 'utf8'));
    const draft = {
      food_type: 'Packaged', allergens: 'Wheat', storage_instructions: 'Keep dry',
      pickup_start: '2030-01-01T10:00Z', pickup_end: '2030-01-01T11:00Z',
      time_zone: 'UTC', handling_acknowledged: true, vegetarian: null,
    };
    const publish = (value: unknown) => db.query('select public.mealshare_publish_food_v2($1::jsonb)', [JSON.stringify(value)]);
    await assert.rejects(publish({ ...draft, vegetarian: true }), /declarations could not be saved/);
    assert.deepEqual((await db.query('select * from listings')).rows, []);
    await publish(draft);
    assert.equal((await db.query('select * from listings')).rows.length, 1);
    assert.deepEqual((await db.query('select public.mealshare_pilot_capabilities_v1() as flags')).rows,
      [{ flags: { publishing: true, recovery: false, incidents: false, role_switch: false } }]);
  } finally { await db.close(); }
});
