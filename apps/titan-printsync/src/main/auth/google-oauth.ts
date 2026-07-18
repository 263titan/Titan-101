// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Google OAuth 2.0 for Gemini AI
// Opens a BrowserWindow for Google sign-in, stores tokens securely.
// ─────────────────────────────────────────────────────────────────────────────

import { BrowserWindow, ipcMain, safeStorage } from 'electron';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { createLogger } from '@titan/common';

const log = createLogger('google-oauth');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Config ───────────────────────────────────────────────────────────────────
// Register these in Google Cloud Console:
//   - OAuth 2.0 Client ID (Desktop app)
//   - Enable Gemini API
//   - Add redirect URI: com.titanprintsync://oauth/callback

const GOOGLE_CLIENT_ID = process.env.TITAN_GOOGLE_CLIENT_ID ?? '';
const GOOGLE_CLIENT_SECRET = process.env.TITAN_GOOGLE_CLIENT_SECRET ?? '';
const REDIRECT_URI = 'http://127.0.0.1:0/oauth/callback'; // port 0 = random
const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/generative-language',
];

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

// ── Token storage ────────────────────────────────────────────────────────────

const TOKEN_FILE = path.join(
  process.env.HOME ?? process.env.USERPROFILE ?? '.',
  '.titan-printsync',
  'google-tokens.json',
);

interface TokenData {
  access_token: string;
  refresh_token?: string;
  expires_at: number;
  email?: string;
}

let cachedTokens: TokenData | null = null;

async function loadTokens(): Promise<TokenData | null> {
  if (cachedTokens) return cachedTokens;
  try {
    if (!existsSync(TOKEN_FILE)) return null;
    const raw = await fs.readFile(TOKEN_FILE, 'utf-8');
    const decrypted = safeStorage.decryptString(Buffer.from(raw, 'base64'));
    cachedTokens = JSON.parse(decrypted) as TokenData;
    return cachedTokens;
  } catch {
    return null;
  }
}

async function saveTokens(tokens: TokenData): Promise<void> {
  const dir = path.dirname(TOKEN_FILE);
  if (!existsSync(dir)) {
    await fs.mkdir(dir, { recursive: true });
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(tokens));
  await fs.writeFile(TOKEN_FILE, encrypted.toString('base64'));
  cachedTokens = tokens;
}

async function clearTokens(): Promise<void> {
  cachedTokens = null;
  try {
    if (existsSync(TOKEN_FILE)) await fs.unlink(TOKEN_FILE);
  } catch { /* ignore */ }
}

// ── Token refresh ────────────────────────────────────────────────────────────

async function refreshAccessToken(tokens: TokenData): Promise<TokenData> {
  if (!tokens.refresh_token) throw new Error('No refresh token available');

  const body = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    client_secret: GOOGLE_CLIENT_SECRET,
    refresh_token: tokens.refresh_token,
    grant_type: 'refresh_token',
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) throw new Error(`Token refresh failed: ${res.status}`);

  const data = await res.json();
  const updated: TokenData = {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? tokens.refresh_token,
    expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    email: tokens.email,
  };

  await saveTokens(updated);
  return updated;
}

async function getValidAccessToken(): Promise<string> {
  const tokens = await loadTokens();
  if (!tokens) throw new Error('Not authenticated. Please sign in with Google.');

  if (Date.now() >= tokens.expires_at - 60_000) {
    const refreshed = await refreshAccessToken(tokens);
    return refreshed.access_token;
  }

  return tokens.access_token;
}

// ── OAuth flow ───────────────────────────────────────────────────────────────

function generateCodeVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(plain: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function parseRedirectUrl(url: string): { code: string } | null {
  try {
    const parsed = new URL(url);
    const code = parsed.searchParams.get('code');
    if (code) return { code };
  } catch { /* ignore */ }
  return null;
}

async function exchangeCode(code: string, codeVerifier: string): Promise<TokenData> {
  const body = new URLSearchParams({
    code,
    client_id: GOOGLE_CLIENT_ID,
    client_secret: GOOGLE_CLIENT_SECRET,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) throw new Error(`Token exchange failed: ${res.status}`);

  const data = await res.json();

  // Get user email
  let email: string | undefined;
  try {
    const userRes = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    if (userRes.ok) {
      const userData = await userRes.json();
      email = userData.email;
    }
  } catch { /* ignore */ }

  const tokens: TokenData = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    email,
  };

  await saveTokens(tokens);
  return tokens;
}

async function performLogin(): Promise<{ email: string; accessToken: string }> {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error(
      'Google OAuth not configured. Set TITAN_GOOGLE_CLIENT_ID environment variable.',
    );
  }

  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await sha256(codeVerifier);
  const state = generateCodeVerifier();

  const authUrl = new URL(AUTH_URL);
  authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', SCOPES.join(' '));
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'consent');

  return new Promise((resolve, reject) => {
    let authWindow: BrowserWindow | null = new BrowserWindow({
      width: 520,
      height: 720,
      title: 'Sign in with Google — Titan PrintSync',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    authWindow.loadURL(authUrl.toString());

    authWindow.webContents.on('will-redirect', async (_event, url) => {
      const result = parseRedirectUrl(url);
      if (result) {
        try {
          const tokens = await exchangeCode(result.code, codeVerifier);
          authWindow?.close();
          authWindow = null;
          resolve({ email: tokens.email ?? 'unknown@gmail.com', accessToken: tokens.access_token });
        } catch (e) {
          reject(e);
        }
      }
    });

    authWindow.on('closed', () => {
      authWindow = null;
      reject(new Error('Auth window closed by user'));
    });
  });
}

// ── Public API ───────────────────────────────────────────────────────────────

export function setupGoogleOAuthHandlers(): void {
  ipcMain.handle('auth:google:login', async () => {
    try {
      log.info('Starting Google OAuth login flow');
      const result = await performLogin();
      log.info('Google OAuth login successful', { email: result.email });
      return { success: true, email: result.email, accessToken: result.accessToken };
    } catch (e) {
      log.error('Google OAuth login failed', e instanceof Error ? e : new Error(String(e)));
      return { success: false, error: String(e) };
    }
  });

  ipcMain.handle('auth:google:logout', async () => {
    await clearTokens();
    log.info('Google OAuth logged out');
    return { success: true };
  });

  ipcMain.handle('auth:google:status', async () => {
    const tokens = await loadTokens();
    return {
      authenticated: !!tokens && Date.now() < (tokens.expires_at ?? 0),
      email: tokens?.email ?? null,
    };
  });

  ipcMain.handle('auth:google:get-token', async () => {
    try {
      const token = await getValidAccessToken();
      return { success: true, accessToken: token };
    } catch (e) {
      return { success: false, error: String(e) };
    }
  });
}
