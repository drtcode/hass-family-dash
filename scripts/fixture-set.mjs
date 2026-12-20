// Which fixture set the dev server answers from, as a pure function so test/fixture-set.test.ts can cover every outcome
// (vite.config.ts imports it; it reads the request header, DASH_FIXTURES and the disk, and passes them in).
// A request header `x-dash-fixtures: house|sample` picks the set for that request and wins over DASH_FIXTURES: npm run shots
// uses it so one dev server can show the made-up house whatever it serves by default. Without a header, the rule is the old one.

/**
 * @param {{ header?: string | string[] | null, env?: string | undefined, haveHouse: boolean }} input
 *   header: the request's x-dash-fixtures value (undefined when absent; '' counts as absent)
 *   env: process.env.DASH_FIXTURES; haveHouse: fixtures/states.json exists
 * @returns {{ set: 'house' | 'sample' } | { status: 400 }}
 * Throws on a bad env value, or env `house` with no snapshot, only when no header decides first. A header of `house` with no
 * snapshot still answers house, so every file is a 404 and a page never gets the sample in its place.
 */
export function pickSet({ header, env, haveHouse }) {
  const asked = Array.isArray(header) ? header.join(', ') : (header ?? '');
  if (asked === 'house' || asked === 'sample') return { set: asked };
  if (asked !== '') return { status: 400 };
  if (env && env !== 'house' && env !== 'sample') throw new Error(`DASH_FIXTURES must be "house" or "sample", not "${env}"`);
  if (env === 'house' && !haveHouse) throw new Error('DASH_FIXTURES=house needs fixtures/states.json: copy the house snapshot into fixtures/ (see CLAUDE.md), or leave DASH_FIXTURES unset');
  return { set: env || (haveHouse ? 'house' : 'sample') };
}
