import { describe, expect, it } from 'vitest';
import { DOCX, HEIC, PDF, jpegBytes, pngBytes } from '@/test/images';
import { checkImage, prepareChatImage, sniffImage } from './images';

const LIMITS = { max_mb: 10, max_px: 4096, max_count: 2, allowed_mime: ['image/jpeg', 'image/png', 'image/heic', 'image/webp'] };

describe('chat image rules (REQ-F-009.3–4)', () => {
  it('detects the type from the content and reads the pixel size', () => {
    expect(sniffImage(jpegBytes(1200, 1600))).toEqual({ mime: 'image/jpeg', width: 1200, height: 1600 });
    expect(sniffImage(pngBytes(640, 480))).toEqual({ mime: 'image/png', width: 640, height: 480 });
    expect(sniffImage(HEIC)).toEqual({ mime: 'image/heic', width: null, height: null });
    expect(sniffImage(PDF)).toBeNull();
    expect(sniffImage(DOCX)).toBeNull();
  });

  it('applies the configured size and pixel limits', () => {
    expect(checkImage(sniffImage(jpegBytes(4096, 3000)), 2_000_000, LIMITS)).toBeNull();
    expect(checkImage(sniffImage(jpegBytes(4097, 3000)), 2_000_000, LIMITS)).toBe('pixels');
    expect(checkImage(sniffImage(pngBytes(100, 100)), 10 * 1024 * 1024 + 1, LIMITS)).toBe('size');
    expect(checkImage(null, 10, LIMITS)).toBe('type');
    expect(checkImage(sniffImage(pngBytes(10, 10)), 10, { ...LIMITS, allowed_mime: ['image/jpeg'] })).toBe('type');
  });

  it('rejects a renamed PDF, converts nothing it cannot, and counts per message', async () => {
    const renamed = new File([PDF], 'visit-door.jpg', { type: 'image/jpeg' });
    expect(await prepareChatImage(renamed, LIMITS, 0)).toEqual({ ok: false, reason: 'type' });
    // No HEIC decoder in this environment → the user is asked for a JPEG instead of sending HEIC as-is.
    expect(await prepareChatImage(new File([HEIC], 'door.heic'), LIMITS, 0)).toEqual({ ok: false, reason: 'heic_unsupported' });
    expect(await prepareChatImage(new File([pngBytes(10, 10)], 'a.png'), LIMITS, 2)).toEqual({ ok: false, reason: 'count' });
    // The detected type wins over the name / claimed type.
    const result = await prepareChatImage(new File([pngBytes(800, 600)], 'photo.jpg', { type: 'image/jpeg' }), LIMITS, 0);
    expect(result.ok && result.image.mime).toBe('image/png');
    expect(result.ok && result.image.file.type).toBe('image/png');
  });
});
