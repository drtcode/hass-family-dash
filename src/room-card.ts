// What a Rooms card shows, as a pure rule. A tablet card is 20% shorter (v0.30), so it has room for one row of
// 56 px tiles and no more (D18: a tile cannot shrink). The rule takes counts, not measures, so it is easy to test;
// the panel draws what it says and puts the rest under "+N more". The room sheet shows everything and doesn't use it.

export type RoomCardSize = 'tablet' | 'phone';

export interface RoomCounts {
  /** Controls the room has (lights, switches, appliances). */
  ctls: number;
  /** Media lines the room has (speakers and TVs that are not offline). */
  media: number;
  /** A leak sensor in the room is wet. */
  wet: boolean;
}

export interface RoomFill {
  /** Controls the card shows. */
  ctls: number;
  /** Media lines the card shows. */
  media: number;
  /** What is cut: the number in "+N more". */
  more: number;
}

/** The phone card keeps its auto height, so it keeps the rule it had: four controls, media only when they fit. */
export const PHONE_CONTROLS = 4;

export function roomFill({ ctls, media, wet }: RoomCounts, size: RoomCardSize): RoomFill {
  let c: number;
  let m: number;
  if (size === 'phone') {
    c = Math.min(ctls, PHONE_CONTROLS);
    m = Math.min(media, ctls > PHONE_CONTROLS ? 0 : c > 2 ? 1 : 2);
  } else if (wet) {
    // The "Water detected" line takes the card; everything else waits under "+N more".
    c = 0;
    m = 0;
  } else if (ctls === 0) {
    c = 0;
    m = Math.min(media, 2);
  } else if (ctls <= 2) {
    c = ctls;
    m = Math.min(media, 1);
  } else {
    c = 2;
    m = 0;
  }
  return { ctls: c, media: m, more: ctls - c + media - m };
}
