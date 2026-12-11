import { test } from 'node:test';
import assert from 'node:assert/strict';

// A tiny stand-in for the browser: counts listeners and records events.
const events: Array<{ type: string; detail: unknown }> = [];
let attached = 0;
const target = {
  addEventListener: () => { attached++; },
  removeEventListener: () => { attached--; },
  dispatchEvent: (e: any) => { events.push({ type: e.type, detail: e.detail }); return true; },
};
const g = globalThis as any;
g.window = { ...target, setInterval: () => 1 };
g.document = { querySelector: () => null };
g.location = { pathname: '/family' };
g.history = { replaceState: (_s: unknown, _t: string, url: string) => { g.location.pathname = url; } };
g.CustomEvent = class { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } };

const guard = await import('../src/kiosk-guard.ts');
let t = 0;
guard.setClock(() => t);

test('arming three times attaches one set of listeners', () => {
  guard.reset();
  attached = 0;
  for (let i = 0; i < 3; i++) { guard.arm({ kid: true }); guard.disarm(); }
  assert.equal(guard.listenerCount(), 1);
  assert.equal(attached, 2); // pointerdown + keydown, once
});

test('hold opens the drawer; a minute idle closes it and brings a kid home', () => {
  guard.reset();
  events.length = 0;
  t = 0;
  guard.arm({ kid: true });
  assert.deepEqual(events.at(-1), { type: 'hass-toggle-menu', detail: { open: true } });
  g.location.pathname = '/config/dashboard';
  t = 59_000; guard.check();
  assert.ok(guard.isArmed(), 'not yet');
  t = 61_000; guard.check();
  assert.ok(events.some((e) => e.type === 'hass-toggle-menu' && (e.detail as any).open === false));
  assert.equal(g.location.pathname, '/family');
  assert.ok(events.some((e) => e.type === 'location-changed'));
  assert.ok(!guard.isArmed());
});

test('a grown-up is never moved off their page', () => {
  guard.reset();
  events.length = 0;
  t = 0;
  g.location.pathname = '/family';
  guard.arm({ kid: false });
  g.location.pathname = '/config/dashboard';
  t = 120_000; guard.check();
  assert.ok(events.some((e) => e.type === 'hass-toggle-menu' && (e.detail as any).open === false));
  assert.equal(g.location.pathname, '/config/dashboard');
  assert.ok(!events.some((e) => e.type === 'location-changed'));
});
