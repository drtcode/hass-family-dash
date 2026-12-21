// The few icons Home Assistant settings may name, imported one by one (never
// all of MDI): a registry icon outside this list falls back to a generic one.
import {
  mdiBroom, mdiCarOutline, mdiCheckboxMarkedCircleOutline, mdiPaw, mdiSprayBottle, mdiToolboxOutline, mdiTrashCanOutline, mdiTreeOutline,
  mdiWaterOutline, mdiWrenchOutline, mdiGarage, mdiHomeFloor0, mdiHomeFloor1, mdiHomeFloor2, mdiHomeFloor3, mdiHomeFloorB, mdiHomeFloorG,
  mdiHomeFloorL, mdiHomeFloorNegative1, mdiHomeOutline, mdiHomeRoof, mdiTree,
} from '@mdi/js';

const BY_NAME: Record<string, string> = {
  'mdi:home-floor-0': mdiHomeFloor0, 'mdi:home-floor-1': mdiHomeFloor1, 'mdi:home-floor-2': mdiHomeFloor2,
  'mdi:home-floor-3': mdiHomeFloor3, 'mdi:home-floor-negative-1': mdiHomeFloorNegative1, 'mdi:home-floor-b': mdiHomeFloorB,
  'mdi:home-floor-g': mdiHomeFloorG, 'mdi:home-floor-l': mdiHomeFloorL, 'mdi:home-roof': mdiHomeRoof,
  'mdi:garage': mdiGarage, 'mdi:tree': mdiTree, 'mdi:home': mdiHomeOutline, 'mdi:home-outline': mdiHomeOutline,
};
const BY_LEVEL: Record<number, string> = { [-1]: mdiHomeFloorNegative1, 0: mdiHomeFloor0, 1: mdiHomeFloor1, 2: mdiHomeFloor2, 3: mdiHomeFloor3 };

/** A floor tab's icon: its own registry icon, then its name, then its level. */
export function floorIcon(f: { name: string; icon?: string | null; level?: number | null }): string {
  if (f.icon && BY_NAME[f.icon]) return BY_NAME[f.icon];
  if (/outside|outdoor|yard|garden/i.test(f.name)) return mdiTree;
  if (/garage/i.test(f.name)) return mdiGarage;
  if (/basement|lower/i.test(f.name)) return mdiHomeFloorB;
  if (/attic|loft|roof/i.test(f.name)) return mdiHomeRoof;
  if (typeof f.level === 'number' && BY_LEVEL[f.level]) return BY_LEVEL[f.level];
  return mdiHomeOutline;
}

/** A chore category's icon by the key the House chores integration stores (section 6.7 of the v0.31.0 plan); an unknown key reads as "other". */
const CATEGORY: Record<string, string> = {
  broom: mdiBroom, wrench: mdiWrenchOutline, tree: mdiTreeOutline, spray: mdiSprayBottle, trash: mdiTrashCanOutline, paw: mdiPaw,
  car: mdiCarOutline, tools: mdiToolboxOutline, water: mdiWaterOutline, other: mdiCheckboxMarkedCircleOutline,
};
export const categoryIcon = (key: string | undefined): string => CATEGORY[key ?? ''] ?? mdiCheckboxMarkedCircleOutline;
