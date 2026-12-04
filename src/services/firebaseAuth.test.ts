import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFirebaseConfig } from './firebaseAuth.ts';

test('Firebase Web configuration fails closed when project settings are absent', () => {
  assert.throws(() => validateFirebaseConfig({ apiKey: '', authDomain: '', projectId: '', appId: '' }), /settings are missing/);
});

test('Firebase Web configuration retains the supplied project ID', () => {
  const result = validateFirebaseConfig({ apiKey: 'public-key', authDomain: 'test.firebaseapp.com', projectId: 'test-project', appId: 'test-app' });
  assert.equal(result.projectId, 'test-project');
});
