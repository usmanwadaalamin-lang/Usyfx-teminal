import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import type { App, ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';

export type FirebaseAdminMode = 'service_account_json' | 'env_vars' | 'adc_fallback';

interface AppletFirebaseConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readAppletConfig(): AppletFirebaseConfig {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as AppletFirebaseConfig;
    }
  } catch (err) {
    console.error('Failed to read firebase-applet-config.json:', err);
  }
  return {};
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractPemFromCandidate(input: string): string {
  let s = input.replace(/^\uFEFF/, '').trim();
  // Strip trailing JSON punctuation left over from partial copy/paste
  s = s.replace(/,\s*$/, '').trim();
  s = stripOuterQuotes(s).replace(/,\s*$/, '').trim();

  // If user pasted `"private_key": "-----BEGIN..."` or full JSON into FIREBASE_PRIVATE_KEY
  if (s.includes('"private_key"') || s.includes('"privateKey"')) {
    const obj = tryParseJsonObject(s) || tryParseJsonObject(`{${s.replace(/,\s*$/, '')}}`);
    const extracted =
      obj && typeof obj.private_key === 'string'
        ? obj.private_key
        : obj && typeof obj.privateKey === 'string'
          ? obj.privateKey
          : '';
    if (extracted) s = extracted;
  }

  // Convert escaped newlines / carriage returns / escaped quotes
  s = s
    .replace(/\\+"/g, '"')
    .replace(/\\+r\\+n/g, '\n')
    .replace(/\\+n/g, '\n')
    .replace(/\\+r/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  s = stripOuterQuotes(s).replace(/,\s*$/, '').trim();

  // Handle base64-encoded PEM key (common on hosting dashboards)
  if (!s.includes('BEGIN ') && /^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 100) {
    try {
      const decoded = Buffer.from(s.replace(/\s+/g, ''), 'base64').toString('utf-8').trim();
      if (decoded.includes('BEGIN ')) {
        s = decoded.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      }
    } catch {
      // ignore invalid base64
    }
  }

  // Re-wrap flattened / space-separated PEM keys cleanly into 64-char base64 lines
  const pemMatch = s.match(
    /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----([\s\S]*?)-----END \1-----/,
  );
  if (pemMatch) {
    const label = pemMatch[1];
    const body = pemMatch[2].replace(/[^A-Za-z0-9+/=]/g, '');
    const wrapped = body.match(/.{1,64}/g)?.join('\n') || body;
    return `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
  }

  return s;
}

function normalizePrivateKey(raw: string): string {
  const normalized = extractPemFromCandidate(raw);
  const hasBegin = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(normalized);
  const hasEnd = /-----END [A-Z0-9 ]*PRIVATE KEY-----/.test(normalized);

  if (!hasBegin && !hasEnd) {
    throw new Error(
      'Private key is missing BEGIN/END PRIVATE KEY headers. Paste the unmodified key from your service account JSON.',
    );
  }
  if (!hasBegin) {
    throw new Error('Private key is missing the BEGIN PRIVATE KEY header.');
  }
  if (!hasEnd) {
    throw new Error(
      'Private key appears truncated (missing END PRIVATE KEY footer). Paste the full key without cutting it off.',
    );
  }

  // Validate PEM structure with OpenSSL before passing to firebase-admin cert()
  try {
    crypto.createPrivateKey({ key: normalized, format: 'pem' });
  } catch {
    throw new Error(
      'Private key body is malformed or corrupted. Download a fresh service account JSON key from Firebase Console and update FIREBASE_SERVICE_ACCOUNT.',
    );
  }

  return normalized;
}

function tryParseJsonObject(candidate: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(candidate);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    if (typeof value === 'string') {
      const inner: unknown = JSON.parse(value);
      if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
        return inner as Record<string, unknown>;
      }
    }
  } catch {
    // Try next normalization strategy
  }
  return null;
}

function parseServiceAccountJson(raw: string): ServiceAccount {
  const base = raw.replace(/^\uFEFF/, '').trim();
  const unquoted = stripOuterQuotes(base);
  const unescaped = unquoted.replace(/\\"/g, '"');

  const candidates: string[] = [base, unquoted, unescaped];

  // Handle pasted JSON body missing outer { } (e.g. starting with `"type": "service_account",...`)
  for (const s of [base, unquoted, unescaped]) {
    if (!s.startsWith('{') && /^"[a-zA-Z0-9_]+"\s*:/.test(s)) {
      const body = s.replace(/,\s*$/, '');
      candidates.push(`{${body}}`);
    }
  }

  // Handle raw multi-line newlines pasted inside JSON string values
  for (const s of [...candidates]) {
    if (s.includes('\n') || s.includes('\r')) {
      candidates.push(s.replace(/\r?\n/g, '\\n'));
    }
  }

  // Handle base64-encoded service account JSON
  if (/^[A-Za-z0-9+/=\s]+$/.test(unquoted) && unquoted.length > 40) {
    try {
      const decoded = Buffer.from(unquoted.replace(/\s+/g, ''), 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) {
        candidates.push(decoded);
      }
    } catch {
      // Not valid base64
    }
  }

  let parsed: Record<string, unknown> | null = null;
  for (const candidate of candidates) {
    parsed = tryParseJsonObject(candidate);
    if (parsed) break;
  }

  if (!parsed) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the complete JSON object starting with { and ending with }.',
    );
  }

  const projectId =
    typeof parsed.project_id === 'string'
      ? parsed.project_id.trim()
      : typeof parsed.projectId === 'string'
        ? parsed.projectId.trim()
        : '';
  const clientEmail =
    typeof parsed.client_email === 'string'
      ? parsed.client_email.trim()
      : typeof parsed.clientEmail === 'string'
        ? parsed.clientEmail.trim()
        : '';
  const privateKeyRaw =
    typeof parsed.private_key === 'string'
      ? parsed.private_key
      : typeof parsed.privateKey === 'string'
        ? parsed.privateKey
        : '';

  if (!projectId || !clientEmail || !privateKeyRaw) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT is missing required fields (project_id, client_email, private_key).',
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT has an invalid client_email format.',
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKeyRaw),
  };
}

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;
let cachedMode: FirebaseAdminMode = 'adc_fallback';
let cachedProjectId = '';
let cachedDatabaseId = '';
let cachedInitError: string | null = null;
let initAttempted = false;

function initFirebaseAdmin(): App | null {
  if (cachedApp) return cachedApp;
  if (initAttempted && !getApps().length) return null;
  initAttempted = true;

  const appletCfg = readAppletConfig();
  const safeProjectIdPattern = /^[a-z][a-z0-9\-]{4,29}[a-z0-9]$/;
  const rawEnvProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const validEnvProjectId =
    rawEnvProjectId && safeProjectIdPattern.test(rawEnvProjectId) ? rawEnvProjectId : '';
  if (rawEnvProjectId && !validEnvProjectId) {
    console.warn(
      '[FirebaseAdmin] FIREBASE_PROJECT_ID is not a valid GCP project ID (e.g. gen-lang-client-0388334307); falling back to firebase-applet-config.json. Move any service account JSON strictly to FIREBASE_SERVICE_ACCOUNT.',
    );
  }
  const envProjectId = validEnvProjectId;
  const envClientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const envPrivateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const envServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  const rawEnvDbId = (process.env.FIREBASE_DATABASE_ID || '').trim();
  const safeDbIdPattern = /^[a-zA-Z0-9_\-()]{1,100}$/;
  const validEnvDbId = rawEnvDbId && safeDbIdPattern.test(rawEnvDbId) ? rawEnvDbId : '';
  if (rawEnvDbId && !validEnvDbId) {
    console.warn(
      '[FirebaseAdmin] FIREBASE_DATABASE_ID does not look like a valid Firestore database ID; falling back to firebase-applet-config.json.',
    );
  }
  const databaseId = (validEnvDbId || appletCfg.firestoreDatabaseId || '').trim();

  cachedDatabaseId = databaseId;

  if (getApps().length) {
    cachedApp = getApp();
    cachedProjectId = envProjectId || appletCfg.projectId || '';
    return cachedApp;
  }

  // Priority 1: Full service account JSON in FIREBASE_SERVICE_ACCOUNT
  if (envServiceAccount) {
    try {
      const sa = parseServiceAccountJson(envServiceAccount);
      const safeSaProjectId =
        sa.projectId && safeProjectIdPattern.test(sa.projectId) ? sa.projectId : '';
      cachedProjectId = safeSaProjectId || envProjectId || appletCfg.projectId || '';
      cachedMode = 'service_account_json';
      cachedInitError = null;
      cachedApp = initializeApp({
        credential: cert(sa),
        projectId: cachedProjectId,
      });
      return cachedApp;
    } catch (err) {
      const safeMsg = err instanceof Error ? err.message : 'Invalid FIREBASE_SERVICE_ACCOUNT format.';
      cachedInitError = safeMsg;
      console.warn(`[FirebaseAdmin] ${safeMsg} Falling back to local JSON ledger without crashing server.`);
    }
  }

  // Priority 2: Separate FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
  if (envClientEmail && envPrivateKey) {
    try {
      const projectId = envProjectId || appletCfg.projectId || '';
      if (!projectId) {
        throw new Error(
          'FIREBASE_PROJECT_ID is required when using FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.',
        );
      }
      const cleanEmail = stripOuterQuotes(envClientEmail);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('FIREBASE_CLIENT_EMAIL does not look like a valid service account email.');
      }
      const sa: ServiceAccount = {
        projectId,
        clientEmail: cleanEmail,
        privateKey: normalizePrivateKey(envPrivateKey),
      };
      cachedProjectId = projectId;
      cachedMode = 'env_vars';
      cachedInitError = null;
      cachedApp = initializeApp({
        credential: cert(sa),
        projectId,
      });
      return cachedApp;
    } catch (err) {
      const safeMsg = err instanceof Error ? err.message : 'Invalid Firebase env var credentials.';
      cachedInitError = safeMsg;
      console.warn(`[FirebaseAdmin] ${safeMsg} Falling back to local JSON ledger without crashing server.`);
    }
  }

  // Priority 3: Fallback to projectId-only init (supports verifyIdToken without IAM, and ADC on GCP/Cloud Run)
  const fallbackProjectId = envProjectId || appletCfg.projectId || '';
  if (!fallbackProjectId) {
    console.warn('No Firebase projectId configured for Firebase Admin SDK.');
    return null;
  }
  cachedProjectId = fallbackProjectId;
  cachedMode = 'adc_fallback';
  cachedApp = initializeApp({ projectId: fallbackProjectId });
  return cachedApp;
}

export function getAdminApp(): App | null {
  return initFirebaseAdmin();
}

export function getAdminAuth() {
  const app = initFirebaseAdmin();
  if (!app) {
    throw new Error('Firebase Admin SDK is not initialized.');
  }
  return getAuth(app);
}

export function getAdminDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  const app = initFirebaseAdmin();
  if (!app) return null;

  const db =
    cachedDatabaseId && cachedDatabaseId !== '(default)'
      ? getFirestore(app, cachedDatabaseId)
      : getFirestore(app);

  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Ignore if settings were already locked by a prior call
  }

  cachedDb = db;
  return cachedDb;
}

export function hasExplicitServiceAccount(): boolean {
  initFirebaseAdmin();
  return cachedMode === 'service_account_json' || cachedMode === 'env_vars';
}

export async function verifyAdminCredential(): Promise<{ ok: boolean; reason?: string }> {
  const app = initFirebaseAdmin();
  if (!app) {
    return { ok: false, reason: cachedInitError || 'Firebase Admin SDK is not initialized.' };
  }
  const cred = app.options.credential;
  if (!cred || typeof cred.getAccessToken !== 'function') {
    return { ok: false, reason: 'No valid OAuth credential provider configured on Firebase Admin app.' };
  }
  try {
    const token = await cred.getAccessToken();
    if (!token || !token.access_token) {
      return { ok: false, reason: 'OAuth credential returned an empty access token.' };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to mint OAuth2 access token.';
    return { ok: false, reason: msg };
  }
}

export function clearFailedFirestoreCache(reason: string): void {
  cachedDb = null;
  cachedInitError = reason;
}

export function getFirebaseAdminInfo() {
  initFirebaseAdmin();
  return {
    mode: cachedMode,
    projectId: cachedProjectId,
    databaseId: cachedDatabaseId || '(default)',
    initError: cachedInitError,
  };
}
