import fs from 'node:fs';

/**
 * Courtyard layout modeled from the residential site plan (19 apartments, 29 bays AP1–AP29).
 * House-front spots use apartment codes (e.g. D6, B2, A1-1/A1-2); courtyard island bays use numbers (22–29).
 * Coordinates use SVG viewBox "0 0 920 1080".
 */

export const APARTMENTS = [
  { id: 'A1', building: 'A', frontSpots: ['A1-1', 'A1-2'], defaultSpot: 'A1-2' },
  { id: 'B2', building: 'B', frontSpots: ['B2'], defaultSpot: 'B2' },
  { id: 'B3', building: 'B', frontSpots: ['B3'], defaultSpot: 'B3' },
  { id: 'C4', building: 'C', frontSpots: ['C4'], defaultSpot: 'C4' },
  { id: 'C5', building: 'C', frontSpots: ['C5'], defaultSpot: 'C5' },
  { id: 'D6', building: 'D', frontSpots: ['D6'], defaultSpot: 'D6' },
  { id: 'D7', building: 'D', frontSpots: ['D7'], defaultSpot: 'D7' },
  { id: 'E8', building: 'E', frontSpots: [], defaultSpot: '22' },
  { id: 'E9', building: 'E', frontSpots: ['E9'], defaultSpot: 'E9' },
  { id: 'F10', building: 'F', frontSpots: ['F10'], defaultSpot: 'F10' },
  { id: 'F11', building: 'F', frontSpots: ['F11'], defaultSpot: 'F11' },
  { id: 'G12', building: 'G', frontSpots: ['G12'], defaultSpot: 'G12' },
  { id: 'G13', building: 'G', frontSpots: ['G13'], defaultSpot: 'G13' },
  { id: 'H14', building: 'H', frontSpots: ['H14'], defaultSpot: 'H14' },
  { id: 'H15', building: 'H', frontSpots: ['H15'], defaultSpot: 'H15' },
  { id: 'I16', building: 'I', frontSpots: ['I16'], defaultSpot: 'I16' },
  { id: 'I17', building: 'I', frontSpots: ['I17'], defaultSpot: 'I17' },
  { id: 'J18', building: 'J', frontSpots: ['J18-1', 'J18-2'], defaultSpot: 'J18-2' },
  { id: 'K19', building: 'K', frontSpots: ['K19-1', 'K19-2'], defaultSpot: 'K19-2' },
];

export const BUILDINGS = [
  // Single houses (A1, K19, J18) and duplexes (B–I) arranged around the curved courtyard
  { id: 'K', units: ['K19'], x: 348, y: 108, w: 80, h: 120, rot: 0 },
  { id: 'J', units: ['J18'], x: 492, y: 162, w: 78, h: 122, rot: 31 },
  { id: 'I', units: ['I17', 'I16'], x: 588, y: 274, w: 124, h: 102, rot: -33 },
  { id: 'H', units: ['H15', 'H14'], x: 644, y: 406, w: 126, h: 104, rot: -15 },
  { id: 'G', units: ['G13', 'G12'], x: 656, y: 558, w: 126, h: 104, rot: 4 },
  { id: 'F', units: ['F11', 'F10'], x: 632, y: 702, w: 124, h: 102, rot: 19 },
  { id: 'E', units: ['E9', 'E8'], x: 542, y: 842, w: 120, h: 98, rot: 44 },
  { id: 'D', units: ['D6', 'D7'], x: 308, y: 884, w: 118, h: 96, rot: -64 },
  { id: 'C', units: ['C4', 'C5'], x: 182, y: 774, w: 122, h: 100, rot: -34 },
  { id: 'B', units: ['B2', 'B3'], x: 126, y: 632, w: 126, h: 102, rot: -4 },
  { id: 'A', units: ['A1'], x: 126, y: 514, w: 122, h: 66, rot: 0 },
];

export const DEFAULT_SPOTS = [
  // House-front spots (AP1–AP21)
  { id: 'A1-1', planId: 'AP1', label: 'A1-1', zone: 'front', defaultApt: 'A1', cx: 288, cy: 522, rot: 0 },
  { id: 'A1-2', planId: 'AP2', label: 'A1-2', zone: 'front', defaultApt: 'A1', cx: 288, cy: 560, rot: 0 },
  { id: 'B2', planId: 'AP3', label: 'B2', zone: 'front', defaultApt: 'B2', cx: 290, cy: 652, rot: -4 },
  { id: 'B3', planId: 'AP4', label: 'B3', zone: 'front', defaultApt: 'B3', cx: 293, cy: 690, rot: -4 },
  { id: 'C4', planId: 'AP5', label: 'C4', zone: 'front', defaultApt: 'C4', cx: 314, cy: 758, rot: -34 },
  { id: 'C5', planId: 'AP6', label: 'C5', zone: 'front', defaultApt: 'C5', cx: 340, cy: 792, rot: -34 },
  { id: 'D6', planId: 'AP7', label: 'D6', zone: 'front', defaultApt: 'D6', cx: 386, cy: 826, rot: 24 },
  { id: 'D7', planId: 'AP8', label: 'D7', zone: 'front', defaultApt: 'D7', cx: 438, cy: 848, rot: 24 },
  { id: 'E9', planId: 'AP9', label: 'E9', zone: 'front', defaultApt: 'E9', cx: 528, cy: 816, rot: -46 },
  { id: 'F10', planId: 'AP10', label: 'F10', zone: 'front', defaultApt: 'F10', cx: 582, cy: 748, rot: 19 },
  { id: 'F11', planId: 'AP11', label: 'F11', zone: 'front', defaultApt: 'F11', cx: 595, cy: 710, rot: 19 },
  { id: 'G12', planId: 'AP12', label: 'G12', zone: 'front', defaultApt: 'G12', cx: 615, cy: 628, rot: 4 },
  { id: 'G13', planId: 'AP13', label: 'G13', zone: 'front', defaultApt: 'G13', cx: 618, cy: 590, rot: 4 },
  { id: 'H14', planId: 'AP14', label: 'H14', zone: 'front', defaultApt: 'H14', cx: 606, cy: 504, rot: -15 },
  { id: 'H15', planId: 'AP15', label: 'H15', zone: 'front', defaultApt: 'H15', cx: 595, cy: 466, rot: -15 },
  { id: 'I16', planId: 'AP16', label: 'I16', zone: 'front', defaultApt: 'I16', cx: 576, cy: 396, rot: -33 },
  { id: 'I17', planId: 'AP17', label: 'I17', zone: 'front', defaultApt: 'I17', cx: 552, cy: 362, rot: -33 },
  { id: 'J18-1', planId: 'AP18', label: 'J18-1', zone: 'front', defaultApt: 'J18', cx: 508, cy: 322, rot: 30 },
  { id: 'J18-2', planId: 'AP19', label: 'J18-2', zone: 'front', defaultApt: 'J18', cx: 458, cy: 292, rot: 30 },
  { id: 'K19-1', planId: 'AP20', label: 'K19-1', zone: 'front', defaultApt: 'K19', cx: 420, cy: 258, rot: 0 },
  { id: 'K19-2', planId: 'AP21', label: 'K19-2', zone: 'front', defaultApt: 'K19', cx: 356, cy: 258, rot: 0 },

  // Central courtyard island numbered spots (AP22–AP29, 4 pairs of 2)
  { id: '22', planId: 'AP22', label: '22', zone: 'island', defaultApt: null, cx: 460, cy: 702, rot: 22 },
  { id: '23', planId: 'AP23', label: '23', zone: 'island', defaultApt: null, cx: 474, cy: 666, rot: 20 },
  { id: '24', planId: 'AP24', label: '24', zone: 'island', defaultApt: null, cx: 486, cy: 618, rot: 4 },
  { id: '25', planId: 'AP25', label: '25', zone: 'island', defaultApt: null, cx: 488, cy: 582, rot: 2 },
  { id: '26', planId: 'AP26', label: '26', zone: 'island', defaultApt: null, cx: 484, cy: 532, rot: -12 },
  { id: '27', planId: 'AP27', label: '27', zone: 'island', defaultApt: null, cx: 473, cy: 496, rot: -15 },
  { id: '28', planId: 'AP28', label: '28', zone: 'island', defaultApt: null, cx: 452, cy: 446, rot: -32 },
  { id: '29', planId: 'AP29', label: '29', zone: 'island', defaultApt: null, cx: 430, cy: 414, rot: -34 },
];

export const TREES = [
  // Central island trees & perimeter accent trees
  { cx: 434, cy: 374, r: 16 },
  { cx: 412, cy: 464, r: 15 },
  { cx: 422, cy: 546, r: 14 },
  { cx: 414, cy: 652, r: 15 },
  { cx: 442, cy: 744, r: 16 },
  // Smaller accent trees separating island pairs
  { cx: 486, cy: 470, r: 8 },
  { cx: 512, cy: 556, r: 8 },
  { cx: 504, cy: 642, r: 8 },
  // Courtyard corner trees
  { cx: 294, cy: 604, r: 12 },
  { cx: 302, cy: 724, r: 11 },
  { cx: 356, cy: 834, r: 10 },
  { cx: 474, cy: 866, r: 12 },
  { cx: 562, cy: 790, r: 12 },
  { cx: 618, cy: 670, r: 11 },
  { cx: 618, cy: 548, r: 12 },
  { cx: 590, cy: 426, r: 12 },
  { cx: 548, cy: 312, r: 10 },
  { cx: 452, cy: 244, r: 9 },
];

export function loadYardLayout(overridesPath) {
  let overrides = null;
  if (overridesPath && fs.existsSync(overridesPath)) {
    try {
      overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
    } catch (err) {
      console.warn(`[layout] Ignoring invalid JSON in ${overridesPath}: ${err.message}`);
    }
  }

  const labelOverrides = overrides?.spotLabels || {};
  const ownerOverrides = overrides?.spotOwners || {};

  const spots = DEFAULT_SPOTS.map((s) => ({
    ...s,
    label: typeof labelOverrides[s.id] === 'string' && labelOverrides[s.id].trim()
      ? labelOverrides[s.id].trim()
      : s.label,
    defaultApt: Object.prototype.hasOwnProperty.call(ownerOverrides, s.id)
      ? ownerOverrides[s.id]
      : s.defaultApt,
  }));

  return {
    viewBox: '68 38 756 962',
    apartments: APARTMENTS,
    buildings: BUILDINGS,
    spots,
    trees: TREES,
  };
}
