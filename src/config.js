import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '5050', 10);
  const host = env.HOST || '0.0.0.0';
  const dataDir = path.resolve(env.DATA_DIR || './data');
  const retentionDays = Math.max(1, Number.parseInt(env.RETENTION_DAYS || '7', 10) || 7);
  const pinFromEnv = (env.COMMUNITY_PIN || '').trim();
  const communityPin = pinFromEnv || '1234';
  const isDefaultPin = !pinFromEnv;
  const publicUrl = (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');

  fs.mkdirSync(dataDir, { recursive: true });

  // Persist a random HMAC signing secret in DATA_DIR so tokens survive container restarts
  // without relying on cookies or re-entering the PIN after every redeploy.
  const secretPath = path.join(dataDir, '.token-secret');
  let tokenSecret = (env.TOKEN_SECRET || '').trim();
  if (!tokenSecret) {
    if (fs.existsSync(secretPath)) {
      tokenSecret = fs.readFileSync(secretPath, 'utf8').trim();
    } else {
      tokenSecret = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretPath, tokenSecret, { mode: 0o600 });
    }
  }

  return {
    port,
    host,
    dataDir,
    dbPath: path.join(dataDir, 'parking.sqlite'),
    layoutOverridesPath: path.join(dataDir, 'layout-overrides.json'),
    retentionDays,
    communityPin,
    isDefaultPin,
    publicUrl,
    tokenSecret,
  };
}
