// The one sentence at the top of every screen and open sheet while this screen is cut off (I-105): which words, or none.
// Pure, so it is tested without a browser (test/cut-line.test.ts). screens/shared.ts draws it (renderCutLine).

/** `online`: the browser is online. `up`: Home Assistant is connected. Offline wins when both are out: without a network there is no Home Assistant either. */
export function cutLine(online: boolean, up: boolean): string {
  if (!online) return 'This screen is offline. Controls are off until it’s back.';
  if (!up) return 'Can’t reach Home Assistant. Controls are off until it’s back.';
  return '';
}
