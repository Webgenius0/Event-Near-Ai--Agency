/**
 * Chat image rules (REQ-F-009.3–4, spine §5.4) — the same checks as the mobile app, used by the client
 * before upload and by the mock server on receipt:
 * - images only: the type comes from the file's **content** (magic bytes), never from its name or `type`;
 * - JPEG, PNG, WebP as they are; HEIC / HEIF is converted to JPEG on the client before upload;
 * - size and pixel limits (longest side) and the count per message come from GET /app-config `chat_image`.
 */
export type ImageMime = 'image/jpeg' | 'image/png' | 'image/heic' | 'image/webp';

export interface SniffedImage {
  mime: ImageMime;
  /** Null for HEIC (the client converts it first) or a header the parser could not read. */
  width: number | null;
  height: number | null;
}

export interface ChatImageLimits {
  max_mb: number;
  max_px: number;
  max_count: number;
  allowed_mime: readonly string[];
}

export type ImageRejection = 'type' | 'size' | 'pixels' | 'count' | 'heic_unsupported';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);

const ascii = (b: Uint8Array, start: number, length: number) => String.fromCharCode(...b.subarray(start, start + length));
const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u32be = (b: Uint8Array, i: number) => (((b[i] ?? 0) << 24) >>> 0) + (((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
const u24le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    // SOF0–SOF15 carry the frame size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    i += 2 + u16be(b, i + 2);
  }
  return null;
}

function webpSize(b: Uint8Array): { width: number; height: number } | null {
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8X') return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  if (chunk === 'VP8L') {
    const bits = (b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') return { width: ((b[26] ?? 0) | ((b[27] ?? 0) << 8)) & 0x3fff, height: ((b[28] ?? 0) | ((b[29] ?? 0) << 8)) & 0x3fff };
  return null;
}

/** Detects the image type from the first bytes. Anything else (PDF, DOCX, ZIP, a renamed file …) → null. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    const size = jpegSize(b);
    return { mime: 'image/jpeg', width: size?.width ?? null, height: size?.height ?? null };
  }
  if (b.length >= 24 && ascii(b, 1, 3) === 'PNG' && b[0] === 0x89 && ascii(b, 12, 4) === 'IHDR') {
    return { mime: 'image/png', width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (b.length >= 16 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const size = webpSize(b);
    return { mime: 'image/webp', width: size?.width ?? null, height: size?.height ?? null };
  }
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp' && HEIC_BRANDS.has(ascii(b, 8, 4))) {
    return { mime: 'image/heic', width: null, height: null };
  }
  return null;
}

/**
 * Server-side style check of one received file (also used by the client after conversion).
 * Returns the problem, or null when the image may be sent.
 */
export function checkImage(sniffed: SniffedImage | null, sizeBytes: number, limits: ChatImageLimits): ImageRejection | null {
  if (!sniffed || !limits.allowed_mime.includes(sniffed.mime)) return 'type';
  if (sizeBytes > limits.max_mb * 1024 * 1024) return 'size';
  if (sniffed.width !== null && sniffed.height !== null && Math.max(sniffed.width, sniffed.height) > limits.max_px) return 'pixels';
  return null;
}

export interface PreparedImage {
  file: File;
  mime: Exclude<ImageMime, 'image/heic'>;
  width: number | null;
  height: number | null;
}

/** HEIC → JPEG in the browser. Works where the browser can decode HEIC (Safari); elsewhere the caller asks for a JPEG. */
async function heicToJpeg(file: File): Promise<File | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) return null;
    return new File([blob], file.name.replace(/\.(heic|heif)$/i, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

async function headOf(file: Blob): Promise<Uint8Array> {
  // The whole file: a JPEG frame header can sit after large EXIF / thumbnail segments.
  return new Uint8Array(await file.arrayBuffer());
}

/**
 * Client check before upload: content type, HEIC conversion, size and pixel limits.
 * `alreadySelected` counts images already attached to the draft message.
 */
export async function prepareChatImage(file: File, limits: ChatImageLimits, alreadySelected: number): Promise<{ ok: true; image: PreparedImage } | { ok: false; reason: ImageRejection }> {
  if (alreadySelected >= limits.max_count) return { ok: false, reason: 'count' };
  let sniffed = sniffImage(await headOf(file));
  let upload = file;
  if (sniffed?.mime === 'image/heic') {
    const converted = await heicToJpeg(file);
    if (!converted) return { ok: false, reason: 'heic_unsupported' };
    upload = converted;
    sniffed = sniffImage(await headOf(converted));
  }
  const problem = checkImage(sniffed, upload.size, limits);
  if (problem || !sniffed || sniffed.mime === 'image/heic') return { ok: false, reason: problem ?? 'type' };
  // Send the detected type, not whatever the file name claimed.
  const typed = upload.type === sniffed.mime ? upload : new File([upload], upload.name, { type: sniffed.mime });
  return { ok: true, image: { file: typed, mime: sniffed.mime, width: sniffed.width, height: sniffed.height } };
}
