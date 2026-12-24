import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  POSTACUTE_SETTINGS,
  postAcuteBodyContent,
  postAcuteFallbackData,
  postAcuteFallbackScript,
  postAcuteSeoDescription,
  postAcuteSeoTitle,
  postAcuteStateBodyContent,
  postAcuteStateFallbackData,
  postAcuteStateFallbackScript,
} from '../../scripts/postacute-prerender.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function loadProvider(dataDir, stateCode, ccn) {
  const data = JSON.parse(
    readFileSync(join(root, `public/data/${dataDir}/states/${stateCode}.json`), 'utf8')
  );
  const provider = (data.providers || []).find((p) => p.ccn === ccn);
  assert.ok(provider, `expected provider ${ccn} in ${dataDir}/${stateCode}`);
  return provider;
}

const settingFor = (id) => POSTACUTE_SETTINGS.find((s) => s.id === id);

describe('post-acute prerender (home-health / ltach crawl fix)', () => {
  it('builds a unique title, description, and static body for Serani Homehealth (757822)', () => {
    const setting = settingFor('home-health');
    const provider = loadProvider('home-health', 'CA', '757822');
    const title = postAcuteSeoTitle(provider, setting);
    assert.match(title, /SERANI HOMEHEALTH/);
    assert.match(title, /Home Health Report/);
    const desc = postAcuteSeoDescription(provider, setting);
    assert.match(desc, /VAN NUYS, CA/);
    const body = postAcuteBodyContent(provider, setting);
    assert.match(body, /SERANI HOMEHEALTH/);
    assert.match(body, /VAN NUYS/);
    assert.match(body, /CCN 757822/);
    assert.match(body, /href="\/home-health"/);
    assert.match(body, /href="\/home-health\/state\/CA"/);
  });

  it('builds static content for the LTACH sample (452091)', () => {
    const setting = settingFor('ltach');
    const provider = loadProvider('ltach', 'TX', '452091');
    const body = postAcuteBodyContent(provider, setting);
    assert.match(body, /LONGVIEW/);
    assert.match(body, /CCN 452091/);
    assert.match(postAcuteSeoTitle(provider, setting), /LTACH Report/);
  });

  it('escapes provider names in body content', () => {
    const setting = settingFor('home-health');
    const body = postAcuteBodyContent(
      { ccn: '1', name: 'A & B <Home>', city: 'X', state: 'CA' },
      setting
    );
    assert.match(body, /A &amp; B &lt;Home&gt;/);
    assert.doesNotMatch(body, /<Home>/);
  });

  it('embeds fallback data with setting, CCN, name, and location', () => {
    const setting = settingFor('ltach');
    const provider = loadProvider('ltach', 'TX', '452091');
    const data = postAcuteFallbackData(provider, setting);
    assert.equal(data.setting, 'ltach');
    assert.equal(data.ccn, '452091');
    assert.match(data.name, /LONGVIEW CONTINUECARE/);
    assert.equal(data.city, 'LONGVIEW');
    assert.equal(data.state, 'TX');
    const script = postAcuteFallbackScript(provider, setting);
    assert.match(script, /<script type="application\/json" id="postacute-provider-fallback">/);
    const parsed = JSON.parse(script.replace(/<[^>]+>/g, ''));
    assert.equal(parsed.ccn, '452091');
  });

  it('state body lists provider links', () => {
    const setting = settingFor('ltach');
    const body = postAcuteStateBodyContent(setting, 'TX', [
      { ccn: '452091', name: 'LONGVIEW CONTINUECARE HOSPITAL', city: 'LONGVIEW' },
    ]);
    assert.match(body, /href="\/ltach\/452091"/);
    assert.match(body, /Texas/);
  });

  it('embeds a state directory snapshot with the real CMS entries', () => {
    const setting = settingFor('ltach');
    const tx = JSON.parse(
      readFileSync(join(root, 'public/data/ltach/states/TX.json'), 'utf8')
    );
    const data = postAcuteStateFallbackData(setting, 'TX', tx.providers);
    assert.equal(data.setting, 'ltach');
    assert.equal(data.state, 'TX');
    assert.equal(data.providers.length, 38);
    assert.ok(data.providers.some((p) => p.ccn === '452091'));
    assert.ok(data.providers.every((p) => p.ccn && p.name));
    const script = postAcuteStateFallbackScript(setting, 'TX', tx.providers);
    assert.match(script, /<script type="application\/json" id="postacute-state-fallback">/);
    const parsed = JSON.parse(script.replace(/<[^>]+>/g, ''));
    assert.equal(parsed.providers.length, 38);
  });
});
