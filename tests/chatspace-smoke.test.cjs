/**
 * ChatSpace browser-app smoke tests.
 *
 * Run from the repository root:
 *   node --test tests/chatspace-smoke.test.cjs
 *
 * These tests check the shipped HTML/JavaScript structure. They do not replace
 * real sign-in, two-account messaging, storage, or mobile-device tests.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('main app shell and responsive viewport exist', () => {
  assert.match(html, /<meta[^>]+name=["']viewport["']/i);
  for (const id of ['authScreen', 'appScreen', 'sidebar', 'conversationList',
    'chatMain', 'welcomeState', 'chatView', 'messages', 'messageInput',
    'quickAddFab', 'updatesNavBtn', 'profileBtn']) {
    assert.ok(html.includes('id="' + id + '"'), 'Missing app element: ' + id);
  }
});

test('static HTML IDs are unique', () => {
  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const ids = [...markup.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual([...new Set(duplicates)], [], 'Duplicate static IDs: ' + [...new Set(duplicates)].join(', '));
});

test('inline application JavaScript parses as an ES module', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(m => m[2].trim());
  assert.ok(scripts.length > 0, 'No inline application script found');
  for (const [index, match] of scripts.entries()) {
    const checked = spawnSync(process.execPath, ['--check', '--input-type=module'], {
      input: match[2], encoding: 'utf8'
    });
    assert.equal(checked.status, 0,
      'Inline script ' + (index + 1) + ' has a syntax error:\n' + checked.stderr);
  }
});

test('core chat features remain connected to the interface', () => {
  for (const feature of [
    'openNewChatModal', 'openAddContactModal', 'showMyContactCode',
    'openCreateGroupModal', 'openJoinGroupModal', 'openProfileModal',
    'openUpdates', 'openCreatePollModal', 'voteInPoll',
    'startCall', 'sendMessage'
  ]) {
    assert.ok(html.includes(feature), 'Expected feature hook missing: ' + feature);
  }
  assert.match(html, /chat_polls/);
  assert.match(html, /chat_poll_votes/);
  assert.match(html, /chatspace-poll:/);
});

test('new-chat menu explains the main ways to connect', () => {
  for (const phrase of ['New chat', 'Add a contact', 'Share my code',
    'New group', 'Join a group']) {
    assert.ok(html.includes(phrase), 'Missing menu item: ' + phrase);
  }
});
