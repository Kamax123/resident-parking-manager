import fs from 'node:fs';
import {
  APARTMENTS,
  BUILDINGS,
  DEFAULT_SPOTS,
  TREES,
  buildYardLayout,
} from '../../public/yardLayout.js';

export { APARTMENTS, BUILDINGS, DEFAULT_SPOTS, TREES, buildYardLayout };

export function loadYardLayout(overridesPath) {
  let overrides = null;
  if (overridesPath && fs.existsSync(overridesPath)) {
    try {
      overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
    } catch (err) {
      console.warn(`[layout] Ignoring invalid JSON in ${overridesPath}: ${err.message}`);
    }
  }
  return buildYardLayout(overrides);
}
