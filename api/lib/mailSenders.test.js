import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function jsFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) found.push(...jsFiles(full));
    else if (name.endsWith('.js') && !name.endsWith('.test.js')) found.push(full);
  }
  return found;
}

test('Resend is only used by paid brief delivery', () => {
  const hits = jsFiles(apiRoot)
    .filter((file) => readFileSync(file, 'utf8').includes('api.resend.com'))
    .map((file) => path.relative(apiRoot, file));
  assert.deepEqual(hits, ['lib/briefDelivery.js']);
});

test('the paid brief email runs only after a verified Stripe payment', () => {
  const webhook = readFileSync(path.join(apiRoot, 'stripe-webhook.js'), 'utf8');
  const delivery = readFileSync(path.join(apiRoot, 'lib/briefDelivery.js'), 'utf8');
  const signatureAt = webhook.indexOf('stripe.webhooks.constructEvent');
  const sendAt = webhook.indexOf('deliverBriefEmail(');
  assert.ok(signatureAt > 0, 'webhook must verify the Stripe signature');
  assert.ok(sendAt > signatureAt, 'mail must follow signature verification');
  assert.match(webhook, /session\.mode === 'payment'/);
  assert.match(delivery, /assertPaidFacilityBriefSession/);
  assert.match(delivery, /if \(!built\) return/);
  const callers = jsFiles(apiRoot).filter((file) => (
    readFileSync(file, 'utf8').includes('deliverBriefEmail')
  )).map((file) => path.relative(apiRoot, file));
  assert.deepEqual(callers.sort(), ['lib/briefDelivery.js', 'stripe-webhook.js']);
});

test('the retired free-report route does not reference Resend', () => {
  const route = readFileSync(path.join(apiRoot, 'send-free-report.js'), 'utf8');
  assert.doesNotMatch(route, /resend/i);
  assert.doesNotMatch(route, /freeReportEmail/);
});
