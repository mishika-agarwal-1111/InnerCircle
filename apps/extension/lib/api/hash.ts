/**
 * Computes a lowercase 64-character SHA-256 hex digest using Web Crypto.
 */
export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : new Uint8Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Strips an optional `data:<mime>;base64,` prefix and returns raw base64 + MIME type.
 */
export function stripDataUrlPrefix(input: string): { base64: string; mimeType: string } {
  const trimmed = input.trim();
  const match = trimmed.match(/^data:([^;,]+)?(?:;charset=[^;,]+)?;base64,([\s\S]*)$/i);
  if (match) {
    return {
      mimeType: (match[1] || 'image/png').toLowerCase(),
      base64: match[2].replace(/\s+/g, ''),
    };
  }
  return {
    mimeType: 'image/png',
    base64: trimmed.replace(/\s+/g, ''),
  };
}
