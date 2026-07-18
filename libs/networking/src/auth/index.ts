// ─────────────────────────────────────────────────────────────────────────────
// Titan OAuth2 PKCE Auth Client
// Desktop OAuth2 flow: opens system browser, receives redirect via titan:// scheme.
// ─────────────────────────────────────────────────────────────────────────────
import { createHash, randomBytes } from 'crypto';
import { createLogger, isExpired } from '@titan/common';
import type { User } from '@titan/common';

const log = createLogger('auth');

export interface AuthConfig {
  authUrl:     string;
  tokenUrl:    string;
  clientId:    string;
  redirectUri: string;  // e.g. 'titan://auth/callback'
  scopes:      string[];
}

export interface TokenSet {
  accessToken:  string;
  refreshToken: string;
  expiresAt:    string;
  idToken?:     string;
}

export interface AuthState {
  isAuthenticated: boolean;
  user:            User | null;
  tokens:          TokenSet | null;
}

/** Simple secure in-memory token store. Electron apps use OS keychain via keytar. */
class TokenStore {
  private stored: TokenSet | null = null;

  set(tokens: TokenSet): void { this.stored = tokens; }
  get(): TokenSet | null        { return this.stored; }
  clear(): void                 { this.stored = null; }
  isValid(): boolean {
    return !!this.stored && !isExpired(this.stored.expiresAt);
  }
}

export class AuthClient {
  private readonly store = new TokenStore();
  private pendingVerifier: string | null = null;
  private pendingState: string | null = null;

  constructor(private readonly config: AuthConfig) {}

  // ── PKCE helpers ────────────────────────────────────────────────────────────
  private generateVerifier(): string {
    return randomBytes(32).toString('base64url');
  }

  private computeChallenge(verifier: string): string {
    return createHash('sha256').update(verifier).digest('base64url');
  }

  // ── Login ───────────────────────────────────────────────────────────────────
  /**
   * Build the authorisation URL to open in the system browser.
   * Call this, open the URL in the default browser, then call handleCallback()
   * when the titan:// redirect arrives.
   */
  buildAuthUrl(): string {
    this.pendingVerifier = this.generateVerifier();
    this.pendingState    = randomBytes(16).toString('hex');

    const params = new URLSearchParams({
      response_type:         'code',
      client_id:             this.config.clientId,
      redirect_uri:          this.config.redirectUri,
      scope:                 this.config.scopes.join(' '),
      state:                 this.pendingState,
      code_challenge:        this.computeChallenge(this.pendingVerifier),
      code_challenge_method: 'S256',
    });

    return `${this.config.authUrl}?${params.toString()}`;
  }

  /**
   * Handle the OAuth2 callback redirect.
   * @param callbackUrl The full titan:// redirect URL received from the browser.
   */
  async handleCallback(callbackUrl: string): Promise<TokenSet> {
    const url    = new URL(callbackUrl);
    const code   = url.searchParams.get('code');
    const state  = url.searchParams.get('state');
    const errParam = url.searchParams.get('error');

    if (errParam) throw new Error(`OAuth2 error: ${errParam} — ${url.searchParams.get('error_description') ?? ''}`);
    if (!code)   throw new Error('No authorization code in callback');
    if (state !== this.pendingState) throw new Error('OAuth2 state mismatch — possible CSRF');
    if (!this.pendingVerifier) throw new Error('No pending PKCE verifier');

    const tokens = await this.exchangeCode(code, this.pendingVerifier);
    this.pendingVerifier = null;
    this.pendingState    = null;

    this.store.set(tokens);
    log.info('Auth: login successful');
    return tokens;
  }

  private async exchangeCode(code: string, verifier: string): Promise<TokenSet> {
    const body = new URLSearchParams({
      grant_type:    'authorization_code',
      client_id:     this.config.clientId,
      redirect_uri:  this.config.redirectUri,
      code,
      code_verifier: verifier,
    });

    const res = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Token exchange failed (${res.status}): ${text}`);
    }

    const data = await res.json() as {
      access_token:  string;
      refresh_token: string;
      expires_in:    number;
      id_token?:     string;
    };

    return {
      accessToken:  data.access_token,
      refreshToken: data.refresh_token,
      expiresAt:    new Date(Date.now() + data.expires_in * 1000).toISOString(),
      idToken:      data.id_token,
    };
  }

  // ── Refresh ─────────────────────────────────────────────────────────────────
  async refreshToken(): Promise<TokenSet> {
    const current = this.store.get();
    if (!current?.refreshToken) throw new Error('No refresh token available');

    const body = new URLSearchParams({
      grant_type:    'refresh_token',
      client_id:     this.config.clientId,
      refresh_token: current.refreshToken,
    });

    const res = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      this.store.clear();
      throw new Error(`Token refresh failed (${res.status})`);
    }

    const data = await res.json() as {
      access_token:  string;
      refresh_token?: string;
      expires_in:    number;
    };

    const tokens: TokenSet = {
      accessToken:  data.access_token,
      refreshToken: data.refresh_token ?? current.refreshToken,
      expiresAt:    new Date(Date.now() + data.expires_in * 1000).toISOString(),
    };

    this.store.set(tokens);
    log.info('Auth: token refreshed');
    return tokens;
  }

  /** Get a valid access token, refreshing automatically if needed. */
  async getAccessToken(): Promise<string> {
    if (this.store.isValid()) return this.store.get()!.accessToken;
    const tokens = await this.refreshToken();
    return tokens.accessToken;
  }

  // ── Logout ──────────────────────────────────────────────────────────────────
  logout(): void {
    this.store.clear();
    log.info('Auth: logged out');
  }

  get isAuthenticated(): boolean {
    return this.store.isValid();
  }

  /** Decode JWT payload (no signature verification — server validates). */
  decodeTokenPayload(jwt: string): Record<string, unknown> | null {
    try {
      const parts = jwt.split('.');
      if (parts.length !== 3) return null;
      const payload = Buffer.from(parts[1]!, 'base64url').toString('utf-8');
      return JSON.parse(payload) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}
