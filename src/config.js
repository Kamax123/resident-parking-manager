import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 16;

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '5050', 10);
  const host = env.HOST || '0.0.0.0';
  const dataDir = path.resolve(env.DATA_DIR || './data');
  const retentionDays = Math.max(1, Number.parseInt(env.RETENTION_DAYS || '7', 10) || 7);

  // Support COMMUNITY_PASSWORD (preferred) with legacy COMMUNITY_PIN env fallback.
  // Never hardcode a real password in source control: if unset, generate an ephemeral 24-char secret.
  const passwordFromEnv = (env.COMMUNITY_PASSWORD || env.COMMUNITY_PIN || '').trim();
  const isGeneratedPassword = !passwordFromEnv;
  const communityPassword = passwordFromEnv || crypto.randomBytes(18).toString('base64url');
  const isWeakPassword = communityPassword.length < MIN_PASSWORD_LENGTH;
  const publicUrl = (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');

  fs.mkdirSync(dataDir, { recursive: true });

  // Persist a random HMAC signing secret in DATA_DIR so tokens survive container restarts
  // without relying on cookies or re-entering the password after every redeploy.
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
    communityPassword,
    isGeneratedPassword,
    isWeakPassword,
    publicUrl,
    tokenSecret,
  };
}
