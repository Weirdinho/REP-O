import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEGAL_DOCS } from './legal.ts';

for (const doc of Object.values(LEGAL_DOCS)) {
  test(`${doc.slug}: sections are well formed`, () => {
    const ids = doc.sections.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, 'duplicate section ids break the table of contents');
    for (const s of doc.sections) {
      assert.ok(s.title.length > 0);
      assert.ok((s.body?.length ?? 0) + (s.bullets?.length ?? 0) > 0, `${s.id} is empty`);
    }
    assert.ok(ids.includes('contact'));
  });
}

test('privacy policy covers the topics the product needs to disclose', () => {
  const ids = LEGAL_DOCS.privacy.sections.map((s) => s.id);
  for (const id of ['collect', 'use', 'health', 'ai', 'sharing', 'analytics', 'payments', 'retention', 'rights', 'children']) assert.ok(ids.includes(id), id);
});

test('legal text makes no certification or guarantee claims', () => {
  const all = JSON.stringify(LEGAL_DOCS).toLowerCase();
  for (const phrase of ['gdpr compliant', 'hipaa', 'iso 27001', 'soc 2', 'guarantee', 'bank-level', 'military-grade']) assert.ok(!all.includes(phrase), phrase);
});
