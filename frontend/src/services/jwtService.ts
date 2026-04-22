/**
 * JWT Service — Demo/Client-side JWT utility
 * NOTE: In production, JWT signing MUST be done server-side. 
 * This implementation is for frontend demo purposes only.
 */
import type { User } from '@/types';

const ISSUER = 'dms-pro';
const TOKEN_TTL_SECONDS = 8 * 3600; // 8 hours

export interface JWTPayload {
    sub: string;
    name: string;
    email: string;
    role: string;
    employeeId: string;
    departmentName?: string;
    iat: number;
    exp: number;
    iss: string;
}

// ─── Base64URL helpers ───────────────────────────────────────────────────────
function b64url(str: string): string {
    return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, p1) =>
        String.fromCharCode(parseInt(p1, 16))
    )).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64urlDecode(str: string): string {
    const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
    try {
        return decodeURIComponent(
            atob(padded).split('').map(c =>
                '%' + c.charCodeAt(0).toString(16).padStart(2, '0')
            ).join('')
        );
    } catch {
        return '';
    }
}

// ─── Deterministic signature (demo-only, NOT cryptographically secure) ───────
const _DEMO_SECRET = 'dms-pro-internal-2026';
function computeSignature(data: string): string {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    const combined = data + _DEMO_SECRET;
    for (let i = 0; i < combined.length; i++) {
        const c = combined.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x9e3779b9);
        h2 = Math.imul(h2 ^ c, 0x5f4a7c15);
        h1 ^= h2 >>> 16;
        h2 ^= h1 >>> 16;
    }
    return b64url(
        ((h1 >>> 0) >>> 0).toString(16).padStart(8, '0') +
        ((h2 >>> 0) >>> 0).toString(16).padStart(8, '0')
    );
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Generate a JWT token for a user (8-hour expiry) */
export function generateJWT(user: User): string {
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const now = Math.floor(Date.now() / 1000);
    const payload: JWTPayload = {
        sub: user.id,
        name: user.fullName,
        email: user.email,
        role: user.role,
        employeeId: user.employeeId,
        departmentName: user.departmentName,
        iat: now,
        exp: now + TOKEN_TTL_SECONDS,
        iss: ISSUER,
    };
    const payloadEncoded = b64url(JSON.stringify(payload));
    const signature = computeSignature(`${header}.${payloadEncoded}`);
    return `${header}.${payloadEncoded}.${signature}`;
}

/** Decode a JWT token and return the payload (no signature verification) */
export function decodeJWT(token: string): JWTPayload | null {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const raw = b64urlDecode(parts[1]);
        if (!raw) return null;
        return JSON.parse(raw) as JWTPayload;
    } catch {
        return null;
    }
}

/** Check if a token is structurally valid and not expired */
export function isTokenValid(token: string | null): boolean {
    if (!token) return false;
    const payload = decodeJWT(token);
    if (!payload) return false;
    return payload.exp > Math.floor(Date.now() / 1000);
}

/** Get the expiry Date of a token */
export function getTokenExpiry(token: string): Date | null {
    const p = decodeJWT(token);
    return p ? new Date(p.exp * 1000) : null;
}

/** Get remaining minutes until token expires */
export function getTokenRemainingMinutes(token: string): number {
    const p = decodeJWT(token);
    if (!p) return 0;
    return Math.max(0, Math.floor((p.exp - Date.now() / 1000) / 60));
}

/** Get human-readable token expiry string */
export function getTokenExpiryString(token: string): string {
    const expiry = getTokenExpiry(token);
    if (!expiry) return 'Không xác định';
    return expiry.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}
