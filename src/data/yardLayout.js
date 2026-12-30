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
  { id: 'A1-1', planId: 'AP1', label: 'A1-1', zone: 'front', defaultApt: 'A1', cx: 284, cy: 526, rot: 0 },
  { id: 'A1-2', planId: 'AP2', label: 'A1-2', zone: 'front', defaultApt: 'A1', cx: 284, cy: 558, rot: 0 },
  { id: 'B2', planId: 'AP3', label: 'B2', zone: 'front', defaultApt: 'B2', cx: 288, cy: 656, rot: -4 },
  { id: 'B3', planId: 'AP4', label: 'B3', zone: 'front', defaultApt: 'B3', cx: 291, cy: 688, rot: -4 },
  { id: 'C4', planId: 'AP5', label: 'C4', zone: 'front', defaultApt: 'C4', cx: 312, cy: 760, rot: -34 },
  { id: 'C5', planId: 'AP6', label: 'C5', zone: 'front', defaultApt: 'C5', cx: 334, cy: 790, rot: -34 },
  { id: 'D6', planId: 'AP7', label: 'D6', zone: 'front', defaultApt: 'D6', cx: 388, cy: 822, rot: 24 },
  { id: 'D7', planId: 'AP8', label: 'D7', zone: 'front', defaultApt: 'D7', cx: 432, cy: 842, rot: 24 },
  { id: 'E9', planId: 'AP9', label: 'E9', zone: 'front', defaultApt: 'E9', cx: 526, cy: 816, rot: -46 },
  { id: 'F10', planId: 'AP10', label: 'F10', zone: 'front', defaultApt: 'F10', cx: 582, cy: 744, rot: 19 },
  { id: 'F11', planId: 'AP11', label: 'F11', zone: 'front', defaultApt: 'F11', cx: 593, cy: 712, rot: 19 },
  { id: 'G12', planId: 'AP12', label: 'G12', zone: 'front', defaultApt: 'G12', cx: 614, cy: 626, rot: 4 },
  { id: 'G13', planId: 'AP13', label: 'G13', zone: 'front', defaultApt: 'G13', cx: 616, cy: 592, rot: 4 },
  { id: 'H14', planId: 'AP14', label: 'H14', zone: 'front', defaultApt: 'H14', cx: 604, cy: 500, rot: -15 },
  { id: 'H15', planId: 'AP15', label: 'H15', zone: 'front', defaultApt: 'H15', cx: 595, cy: 468, rot: -15 },
  { id: 'I16', planId: 'AP16', label: 'I16', zone: 'front', defaultApt: 'I16', cx: 566, cy: 388, rot: -33 },
  { id: 'I17', planId: 'AP17', label: 'I17', zone: 'front', defaultApt: 'I17', cx: 546, cy: 358, rot: -33 },
  { id: 'J18-1', planId: 'AP18', label: 'J18-1', zone: 'front', defaultApt: 'J18', cx: 514, cy: 326, rot: 30 },
  { id: 'J18-2', planId: 'AP19', label: 'J18-2', zone: 'front', defaultApt: 'J18', cx: 468, cy: 298, rot: 30 },
  { id: 'K19-1', planId: 'AP20', label: 'K19-1', zone: 'front', defaultApt: 'K19', cx: 416, cy: 266, rot: 0 },
  { id: 'K19-2', planId: 'AP21', label: 'K19-2', zone: 'front', defaultApt: 'K19', cx: 360, cy: 266, rot: 0 },

  // Central courtyard island numbered spots (AP22–AP29, 4 pairs of 2)
  { id: '22', planId: 'AP22', label: '22', zone: 'island', defaultApt: null, cx: 460, cy: 696, rot: 22 },
  { id: '23', planId: 'AP23', label: '23', zone: 'island', defaultApt: null, cx: 472, cy: 666, rot: 20 },
  { id: '24', planId: 'AP24', label: '24', zone: 'island', defaultApt: null, cx: 484, cy: 616, rot: 4 },
  { id: '25', planId: 'AP25', label: '25', zone: 'island', defaultApt: null, cx: 486, cy: 584, rot: 2 },
  { id: '26', planId: 'AP26', label: '26', zone: 'island', defaultApt: null, cx: 482, cy: 534, rot: -12 },
  { id: '27', planId: 'AP27', label: '27', zone: 'island', defaultApt: null, cx: 472, cy: 502, rot: -15 },
  { id: '28', planId: 'AP28', label: '28', zone: 'island', defaultApt: null, cx: 450, cy: 452, rot: -32 },
  { id: '29', planId: 'AP29', label: '29', zone: 'island', defaultApt: null, cx: 432, cy: 424, rot: -34 },
];

export const TREES = [
  // Central island trees & perimeter accent trees
  { cx: 436, cy: 382, r: 18 },
  { cx: 416, cy: 464, r: 16 },
  { cx: 426, cy: 544, r: 15 },
  { cx: 418, cy: 652, r: 16 },
  { cx: 446, cy: 740, r: 18 },
  // Smaller accent trees separating island pairs
  { cx: 482, cy: 476, r: 9 },
  { cx: 506, cy: 558, r: 9 },
  { cx: 498, cy: 641, r: 9 },
  // Courtyard corner trees
  { cx: 294, cy: 598, r: 13 },
  { cx: 302, cy: 724, r: 12 },
  { cx: 356, cy: 822, r: 11 },
  { cx: 468, cy: 862, r: 13 },
  { cx: 562, cy: 786, r: 13 },
  { cx: 618, cy: 668, r: 12 },
  { cx: 618, cy: 546, r: 13 },
  { cx: 590, cy: 424, r: 13 },
  { cx: 544, cy: 318, r: 11 },
  { cx: 448, cy: 256, r: 10 },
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
    viewBox: '0 0 860 1020',
    apartments: APARTMENTS,
    buildings: BUILDINGS,
    spots,
    trees: TREES,
  };
}
