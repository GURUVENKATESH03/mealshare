import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('role switching is limited to active donors and receivers and is audited', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema mealshare_private;
      create role anon; create role authenticated;
      create function mealshare_private.current_identity_id() returns text language sql stable as $$ select nullif(current_setting('mealshare.test_identity', true), '') $$;
      create table public.roles(id bigint primary key, role_name text);
      create table public.profiles(id bigint primary key, role_id bigint, is_active boolean, account_locked boolean, updated_at timestamp);
      create table mealshare_private.supabase_links(auth_user_id text primary key, profile_id bigint);
      create table mealshare_private.firebase_links(auth_user_id text primary key, profile_id bigint);
      create view mealshare_private.identity_links as select * from mealshare_private.supabase_links union all select * from mealshare_private.firebase_links;
      create table public.audit_logs(user_id bigint, action text, description text, created_at timestamp);
      insert into public.roles values (1,'RECEIVER'),(2,'DONOR'),(3,'ADMIN'),(4,'RUNNER');
      insert into public.profiles(id,role_id,is_active,account_locked) values (1,1,true,false),(2,3,true,false),(3,1,true,true),(4,4,true,false);
      insert into mealshare_private.supabase_links values ('receiver',1),('admin',2),('locked',3);
      insert into mealshare_private.firebase_links values ('runner',4);
    `);
    await db.exec(await readFile(new URL('../../supabase/migrations/20261204164943_allow_public_role_switch.sql', import.meta.url), 'utf8'));
    await assert.rejects(db.query("select public.mealshare_switch_public_role('DONOR')"), /active account/);
    await db.exec("set mealshare.test_identity='receiver'");
    await assert.rejects(db.query("select public.mealshare_switch_public_role('ADMIN')"), /Choose donor or receiver/);
    await db.query("select public.mealshare_switch_public_role('DONOR')");
    assert.equal((await db.query<{ role_id: number }>('select role_id from profiles where id=1')).rows[0].role_id, 2);
    await db.query("select public.mealshare_switch_public_role('DONOR')");
    await db.query("select public.mealshare_switch_public_role('RECEIVER')");
    assert.equal((await db.query<{ count: number }>('select count(*)::int as count from audit_logs')).rows[0].count, 2);
    for (const identity of ['admin', 'locked', 'runner']) {
      await db.exec(`set mealshare.test_identity='${identity}'`);
      await assert.rejects(db.query("select public.mealshare_switch_public_role('DONOR')"), /active account|cannot change role/);
    }
  } finally { await db.close(); }
});
