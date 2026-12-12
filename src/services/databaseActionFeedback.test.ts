import test from 'node:test';
import assert from 'node:assert/strict';
import { actionToast, getActionToasts } from './actionToasts.ts';
import { withDatabaseActionFeedback } from './databaseActionFeedback.ts';

const endpoint = (name: string) => `https://project.supabase.co/rest/v1/rpc/${name}`;
const responseFetch = (response: Response) => (async () => response) as typeof fetch;
test('successful saves create screenshot-style feedback without consuming the caller response', async () => {
  actionToast.clear();
  const response = await withDatabaseActionFeedback(responseFetch(new Response(null, { status: 204 })))(endpoint('mealshare_update_account'), { method: 'POST', body: '{}' });
  assert.equal(response.status, 204); assert.equal(response.bodyUsed, false);
  assert.equal(getActionToasts()[0].message, 'Your save was successful.');
  assert.equal(getActionToasts()[0].type, 'success');
});
test('background reads, auto-read markers and recurring location updates remain quiet', async () => {
  actionToast.clear();
  for (const name of ['mealshare_live_listings', 'mealshare_inbox', 'mealshare_mark_chat_read', 'mealshare_update_pickup_location', 'mealshare_clear_pickup_location', 'mealshare_firebase_account']) {
    await withDatabaseActionFeedback(responseFetch(Response.json([])))(endpoint(name), { method: 'POST', body: '{}' });
  }
  assert.equal(getActionToasts().length, 0);
});
test('backend and network errors report failure without leaking backend details', async () => {
  actionToast.clear();
  const failed = Response.json({ code: '42501', message: 'private backend detail' }, { status: 403 });
  const result = await withDatabaseActionFeedback(responseFetch(failed))(endpoint('mealshare_update_account'), { method: 'POST' });
  assert.equal(getActionToasts()[0].type, 'error');
  assert.doesNotMatch(getActionToasts()[0].message, /private backend/);
  assert.equal((await result.json()).message, 'private backend detail');
  actionToast.clear();
  const failure = new TypeError('Failed to fetch');
  await assert.rejects(withDatabaseActionFeedback(async () => { throw failure; })(endpoint('mealshare_update_account'), { method: 'POST' }), error => error === failure);
  assert.equal(getActionToasts()[0].type, 'error');
});
test('HTTP 200 does not misreport invalid handover codes as successful verification', async () => {
  for (const status of ['INVALID', 'LOCKED', 'EXPIRED', 'USED', 'WINDOW_CLOSED', 'UNAVAILABLE']) {
    actionToast.clear();
    await withDatabaseActionFeedback(responseFetch(Response.json({ status })))(endpoint('mealshare_verify_pickup'), { method: 'POST' });
    assert.equal(getActionToasts()[0].type, 'error', status);
  }
});
test('intentional request cancellation and legacy publish fallback produce no false error', async () => {
  actionToast.clear();
  const abort = new DOMException('Aborted', 'AbortError');
  await assert.rejects(withDatabaseActionFeedback(async () => { throw abort; })(endpoint('mealshare_update_account'), { method: 'POST' }));
  await withDatabaseActionFeedback(responseFetch(Response.json({ code: 'PGRST202' }, { status: 404 })))(endpoint('mealshare_publish_food'), { method: 'POST' });
  assert.equal(getActionToasts().length, 0);
});
test('parameter-dependent feedback handles Request objects and keeps action labels accurate', async () => {
  actionToast.clear();
  await withDatabaseActionFeedback(responseFetch(new Response(null, { status: 204 })))(new Request(endpoint('mealshare_set_saved_listing'), { method: 'POST', body: JSON.stringify({ saved: false }) }));
  assert.match(getActionToasts()[0].message, /removed/);
  actionToast.clear();
  await withDatabaseActionFeedback(responseFetch(new Response(null, { status: 204 })))(endpoint('mealshare_review_claim'), { method: 'POST', body: JSON.stringify({ decision: 'REJECT' }) });
  assert.match(getActionToasts()[0].message, /declined/);
});
test('toast queue stays bounded and repeated messages are consolidated', () => {
  actionToast.clear();
  const id = actionToast.success('Saved');
  assert.equal(actionToast.success('Saved'), id);
  assert.equal(getActionToasts().length, 1);
  actionToast.success('Published'); actionToast.error('Failed'); actionToast.success('Sent');
  assert.equal(getActionToasts().length, 3);
  actionToast.dismiss(getActionToasts()[0].id);
  assert.equal(getActionToasts().length, 2);
  actionToast.clear();
});
