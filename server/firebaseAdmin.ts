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

function normalizePrivateKey(raw: string): string {
  return stripOuterQuotes(raw)
    .replace(/\\+n/g, '\n')
    .replace(/\\+r/g, '')
    .trim();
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
      console.error(`[FirebaseAdmin] ${safeMsg} Falling back without crashing server.`);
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
      const sa: ServiceAccount = {
        projectId,
        clientEmail: stripOuterQuotes(envClientEmail),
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
      console.error(`[FirebaseAdmin] ${safeMsg} Falling back without crashing server.`);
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

export function getFirebaseAdminInfo() {
  initFirebaseAdmin();
  return {
    mode: cachedMode,
    projectId: cachedProjectId,
    databaseId: cachedDatabaseId || '(default)',
    initError: cachedInitError,
  };
}
