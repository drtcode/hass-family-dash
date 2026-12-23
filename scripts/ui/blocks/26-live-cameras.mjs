// test:ui block 26: Live cameras
// Run alone: npm run test:ui -- --only 26
import { check, settled, open, panel, advance, until } from '../helpers.mjs';
export const title = '26. Live cameras';
const camOpen = async (page) => { await panel(page).locator('button.cam').first().click(); await advance(page, 1500); await settled(page); }; // page time: the stream connects
const badge = (page) => panel(page).locator('dash-modal .cbadge').textContent();
const camState = (page) => page.evaluate(() => ({ ...window.__cam }));
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
export default async function () {
  {
    const { page } = await open('?sun=up&view=security&cams=webrtc');
    const p = panel(page);
    await camOpen(page);
    let c = await camState(page);
    check('Camera: WebRTC plays, badge Live', (await badge(page)) === 'Live' && await p.locator('dash-modal video').evaluate((v) => !v.paused && v.readyState >= 2), await badge(page));
    check('Camera: early local candidates wait for the session', c.sent.length >= 1 && c.sent.every((s) => s === 'sess-1'), JSON.stringify(c));
    check('Camera: remote candidates added (object and string)', c.remote === 2, String(c.remote));
    check('Camera: video is muted', await p.locator('dash-modal video').evaluate((v) => v.muted));
    const box = await p.locator('dash-modal .camview').boundingBox();
    check('Camera: wide sheet fills the screen', box.width > 1280 * 0.9 && box.height > 800 * 0.85, JSON.stringify(box));
    await page.keyboard.press('Escape');
    await settled(page);
    c = await camState(page);
    check('Camera: close unsubscribes and closes the connection', c.subs === 0 && c.open === 0 && c.closed === 1, JSON.stringify(c));
    await camOpen(page);
    check('Camera: reopening works', (await badge(page)) === 'Live' && (await camState(page)).open === 1);
    await setHidden(page, true);
    await settled(page);
    c = await camState(page);
    check('Camera: hidden page stops the stream', c.subs === 0 && c.open === 0, JSON.stringify(c));
    await setHidden(page, false); await settled(page);
    await setHidden(page, true); await settled(page);
    await setHidden(page, false);
    await advance(page, 2600); // page time: a second stream, if one were going to open, has had its chance
    c = await camState(page);
    check('Camera: flicker → visible gives exactly 1 stream', c.open === 1 && c.subs === 1 && (await badge(page)) === 'Live', JSON.stringify(c));
    await page.evaluate(() => { window.dash.el.go('now'); });
    await settled(page);
    c = await camState(page);
    check('Camera: changing view ends the stream', c.open === 0 && c.subs === 0, JSON.stringify(c));
    await page.close();
  }
  {
    // Real timers: the harness's recorder and the video run in real time, so a page clock that jumps 4 s leaves a clip too short to play.
    const { page } = await open('?sun=up&view=security&cams=hls', undefined, { clock: false });
    await panel(page).locator('button.cam').first().click();
    let b = '';
    check('Camera: native HLS plays, badge Live', await until(async () => (b = await badge(page).catch(() => '')) === 'Live', 10_000), String(b));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=mjpeg');
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
    await page.route('**/api/camera_proxy_stream/**', (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', body: jpeg }));
    await camOpen(page);
    check('Camera: no video path → MJPEG, badge Live', (await badge(page)) === 'Live' && await panel(page).locator('dash-modal img[src*="camera_proxy_stream"]').count() === 1);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=mjpeg');
    await camOpen(page);
    check('Camera: MJPEG fails → snapshot, badge Snapshot', (await badge(page)) === 'Snapshot' && (await panel(page).locator('dash-modal .cnote').count()) === 1);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=snapshot');
    await camOpen(page);
    check('Camera: no token → snapshot', (await badge(page)) === 'Snapshot');
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=webrtc&user=kiosk');
    await camOpen(page);
    check('Camera: kid-safe can watch live', (await badge(page)) === 'Live');
    await page.close();
  }
  {
    const { page } = await open('?view=security&cams=webrtc', { width: 390, height: 844 });
    await camOpen(page);
    let box;
    check('Camera: phone is full screen', await until(async () => { box = await panel(page).locator('dash-modal .camview').boundingBox(); return box && box.width >= 389 && box.height > 780; }), JSON.stringify(box));
    await page.close();
  }
}
