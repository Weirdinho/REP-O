import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clientIp, clientIpSource, networkOf } from './network.ts';

const before = process.env.RENDER;
after(() => { if (before === undefined) delete process.env.RENDER; else process.env.RENDER = before; });
const req = (ip: string, cf?: string) => ({ ip, headers: cf ? { 'cf-connecting-ip': cf } : {} }) as any;

test('on Render the visitor is the one Cloudflare names, not the proxy in between', () => {
  process.env.RENDER = 'true';
  assert.equal(clientIp(req('10.16.0.4', '102.89.1.2')), '102.89.1.2');
  assert.equal(clientIpSource(req('10.16.0.4', '102.89.1.2')), 'cloudflare');
  assert.equal(clientIp(req('10.16.0.4', 'not an address')), '10.16.0.4');
  assert.equal(clientIp(req('10.16.0.4')), '10.16.0.4');
});
test('anywhere else that header is something a visitor wrote, so it counts for nothing', () => {
  delete process.env.RENDER;
  assert.equal(clientIp(req('203.0.113.9', '1.1.1.1')), '203.0.113.9');
  assert.equal(clientIpSource(req('203.0.113.9', '1.1.1.1')), 'proxy');
});
test('the many IPv6 addresses of one household are one', () => {
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:db8:1:2:ffff:1:2:3'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('102.89.1.2'), '102.89.1.2');
  assert.equal(clientIp(req('::ffff:102.89.1.2')), '102.89.1.2');
});
