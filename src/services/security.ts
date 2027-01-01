import { Capacitor } from '@capacitor/core';
import { NativeBiometric } from 'capacitor-native-biometric';

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateSalt(): string {
  const arr = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return toHex(arr.buffer);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const payload = `mangashelf:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', enc);
    return toHex(digest);
  }
  return fallbackHash(payload);
}

export async function verifyPin(pin: string, salt: string, expectedHash: string): Promise<boolean> {
  const computed = await hashPin(pin, salt);
  return computed === expectedHash;
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export async function isBiometricAvailable(): Promise<{
  available: boolean;
  type: 'native' | 'webauthn' | 'none';
  label: string;
}> {
  if (isNativePlatform()) {
    try {
      const result = await NativeBiometric.isAvailable();
      if (result.isAvailable) {
        return { available: true, type: 'native', label: '指紋 / 生物辨識' };
      }
    } catch {
      return { available: false, type: 'none', label: '不支援' };
    }
    return { available: false, type: 'none', label: '未設定生物辨識' };
  }

  if (
    typeof window !== 'undefined' &&
    window.PublicKeyCredential &&
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
  ) {
    try {
      const ok = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (ok) {
        return { available: true, type: 'webauthn', label: 'Face ID / Touch ID' };
      }
    } catch {
      // Ignore
    }
  }
  return { available: false, type: 'none', label: '不支援' };
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(base64 + pad);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function registerWebAuthnPasskey(): Promise<string | null> {
  if (!window.PublicKeyCredential || !navigator.credentials) return null;
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'MangaShelf 漫畫書閣' },
      user: {
        id: userId,
        name: 'mangashelf-user',
        displayName: 'MangaShelf 讀者',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) return null;
  return bufferToBase64Url(credential.rawId);
}

export async function verifyBiometric(webAuthnCredentialId: string | null): Promise<boolean> {
  if (isNativePlatform()) {
    try {
      await NativeBiometric.verifyIdentity({
        reason: '解鎖 MangaShelf 漫畫書閣',
        title: 'MangaShelf 隱私鎖',
        subtitle: '請使用指紋或生物辨識解鎖書架',
        description: '驗證通過後即可瀏覽您的私人漫畫圖書館',
        useFallback: false,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (!webAuthnCredentialId || !window.PublicKeyCredential || !navigator.credentials) {
    return false;
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: base64UrlToUint8Array(webAuthnCredentialId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}
