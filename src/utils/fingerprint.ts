const FULL_HASH_THRESHOLD = 4 * 1024 * 1024; // 4 MB
const CHUNK_SIZE = 512 * 1024; // 512 KB

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fallbackBytesHash(bytes: Uint8Array): string {
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Computes a fast, content-based fingerprint (`${size}:${sha256}`).
 * - Files <= 4 MB: full SHA-256
 * - Files > 4 MB: SHA-256 over [byteLength, first 512 KB, middle 512 KB, last 512 KB]
 * Accurately detects duplicate PDFs even when renamed, without spiking mobile RAM.
 */
export async function computeFileFingerprint(blob: Blob): Promise<string> {
  const size = blob.size;
  let payload: Uint8Array<ArrayBuffer>;

  if (size <= FULL_HASH_THRESHOLD) {
    const buf = await blob.arrayBuffer();
    payload = new Uint8Array(buf);
  } else {
    const head = new Uint8Array(await blob.slice(0, CHUNK_SIZE).arrayBuffer());
    const midStart = Math.max(0, Math.floor(size / 2) - Math.floor(CHUNK_SIZE / 2));
    const mid = new Uint8Array(await blob.slice(midStart, midStart + CHUNK_SIZE).arrayBuffer());
    const tail = new Uint8Array(await blob.slice(Math.max(0, size - CHUNK_SIZE), size).arrayBuffer());

    const sizeHeader = new TextEncoder().encode(`v1:${size}:`);
    const totalLen = sizeHeader.length + head.length + mid.length + tail.length;
    const combinedBuf = new ArrayBuffer(totalLen);
    payload = new Uint8Array(combinedBuf);

    let offset = 0;
    payload.set(sizeHeader, offset);
    offset += sizeHeader.length;
    payload.set(head, offset);
    offset += head.length;
    payload.set(mid, offset);
    offset += mid.length;
    payload.set(tail, offset);
  }

  let digestHex: string;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', payload);
    digestHex = toHex(digest);
  } else {
    digestHex = fallbackBytesHash(payload);
  }

  return `${size}:${digestHex}`;
}
