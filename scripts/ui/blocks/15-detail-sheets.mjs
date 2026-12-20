// test:ui block 15: Detail sheets
// Run alone: npm run test:ui -- --only 15
import { check, settled, open, panel, lockDoor, until } from '../helpers.mjs';
export const title = '15. Detail sheets';
export default async function () {
  {
    const { page } = await open('?sun=up&sample=1');
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const p = panel(page);
    const chip = p.locator('button.chip', { hasText: 'batteries low' });
    await chip.click();
    await settled(page);
    check('Batteries sheet lists the low ones', await p.locator('dash-modal .brow.low').count() >= 2);
    await page.keyboard.press('Escape');
    await settled(page);
    check('Focus returns to the chip', await until(async () => await chip.evaluate((el) => el.getRootNode().activeElement === el)));
    await p.locator('section.card.fc').click();
    await settled(page);
    check('Forecast sheet: 24 hours and the week', await p.locator('dash-modal .hours24 > div').count() >= 12 && await p.locator('dash-modal .drow').count() >= 3);
    await page.mouse.click(5, 5); // the backdrop
    await settled(page);
    check('Backdrop closes the sheet', await p.locator('dash-modal').count() === 0);
    await p.locator('button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Event sheet shows the description', (await p.locator('dash-modal').textContent()).includes('Bring goggles'));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security');
    const p = panel(page);
    await p.locator('button.cam').first().click();
    await settled(page);
    check('Camera sheet opens (live, or a snapshot with a note)', await p.locator('dash-modal .camsheet').count() === 1);
    await p.getByRole('button', { name: 'Close' }).click();
    await settled(page);
    check('Close button closes the sheet', await p.locator('dash-modal').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=rooms', { width: 1097, height: 617 });
    const p = panel(page);
    await p.getByRole('tab').nth(1).click(); // the second floor, whatever it is called
    const heights = await p.locator('section.room').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
    check('Room cards are all one size', heights.length === 1, heights.join(','));
    const card = p.locator('section.room').filter({ has: page.locator('button.tile') }).first();
    const onCard = await card.locator('button.tile, .tile.off-line').count();
    await card.locator('button.rhead').click();
    await settled(page);
    const inSheet = await p.locator('dash-modal .tile').count();
    check('Room header opens the room sheet with every control', inSheet >= onCard && inSheet > 0, `${onCard} → ${inSheet}`);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=rooms&busy=1', { width: 1097, height: 617 });
    const p = panel(page);
    // The harness adds the extra lights to the first area that has a light; find its floor tab
    const more = p.locator('section.room button.rmore');
    for (let i = 0; i < (await p.getByRole('tab').count()) && !(await more.count()); i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
    }
    await more.first().click();
    await settled(page);
    check('"+N more" opens every control in the room', await p.locator('dash-modal button.tile').count() >= 6);
    await page.close();
  }
}
