import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { conversationsRepository } from '@/lib/api/repositories/conversations.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, SUPER_ADMIN, signIn } from '@/test/accounts';
import { PDF, jpegBytes } from '@/test/images';
import { getDb } from './db';

const MEI = '141'; // Hudson + Lotus Bridge; Lotus Bridge visit on Nov 18 15:00–17:00Z
const WEN = '150'; // Lotus Bridge only
const HUDSON_CHAT = '9001'; // EN-1001 pending, family Grace Chen
const ASSIGNED_CHAT = '9006'; // EN-1006, Mei joined
const DECLINED_CHAT = '9017';
const LOTUS_CHAT = '9026';
const WEEK = { from: '2026-11-15T05:00:00Z', to: '2026-11-22T05:00:00Z' };

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('GET /agency/schedule (G-50–G-56)', () => {
  it("returns only this agency's visits; other agencies' time is only 'unavailable' without a booking id", async () => {
    await signIn(HUDSON_ADMIN);
    const schedule = await agencyRepository.schedule(WEEK);
    expect(schedule.bookings.length).toBeGreaterThan(0);
    expect(schedule.bookings.every((b) => b.agency.id === '11')).toBe(true);
    expect(schedule.bookings.map((b) => b.status)).not.toContain('declined');
    const lotusVisit = schedule.availability.find((a) => a.companion_id === MEI && a.starts_at === '2026-11-18T15:00:00Z');
    expect(lotusVisit).toEqual({ companion_id: MEI, starts_at: '2026-11-18T15:00:00Z', ends_at: '2026-11-18T17:00:00Z', state: 'unavailable', booking_id: null });
    expect(schedule.availability.find((a) => a.state === 'booked' && a.booking_id === '1006')).toBeDefined();
    // Suspended companions (Luis O.) offer no time.
    expect(schedule.availability.some((a) => a.companion_id === '148')).toBe(false);
  });

  it('filters by companion; a companion of another agency is 404; the range is at most 42 days', async () => {
    await signIn(HUDSON_ADMIN);
    const mei = await agencyRepository.schedule({ ...WEEK, companionId: MEI });
    expect(mei.bookings.every((b) => b.companion?.id === MEI)).toBe(true);
    expect(new Set(mei.availability.map((a) => a.companion_id))).toEqual(new Set([MEI]));
    expect((await errorOf(agencyRepository.schedule({ ...WEEK, companionId: WEN }))).code).toBe('NOT_FOUND');
    // Month view across the DST change (42 ET days = 42 × 24 h + 1 h) is accepted; 43 days is not.
    await agencyRepository.schedule({ from: '2026-11-01T04:00:00Z', to: '2026-12-13T05:00:00Z' });
    expect((await errorOf(agencyRepository.schedule({ from: '2026-11-01T04:00:00Z', to: '2026-12-14T05:00:00Z' }))).code).toBe('VALIDATION_ERROR');
  });
});

describe('/conversations (G-57–G-61, ISO-P)', () => {
  it("lists only this agency's chats with per-viewer unread counts; another agency's chat is 404; Super Admin is 403", async () => {
    await signIn(HUDSON_ADMIN);
    // Fixture markers: Olivia has read everything; Grace (family) has not seen Mei's last message.
    expect((await conversationsRepository.get(ASSIGNED_CHAT)).unread_count).toBe(0);
    getDb().readMarkers[ASSIGNED_CHAT]!['101'] = '2026-11-17T01:00:00Z'; // Grace (01:15) and Mei (12:55) wrote since
    const page = await conversationsRepository.list({ page: 1, perPage: 100 });
    expect(page.data.every((c) => c.agency.id === '11')).toBe(true);
    expect(page.data.find((c) => c.id === ASSIGNED_CHAT)?.unread_count).toBe(2);
    expect((await conversationsRepository.list({ page: 1, perPage: 100, filter: { unread: true } })).data.map((c) => c.id)).toEqual([ASSIGNED_CHAT]);
    expect((await conversationsRepository.list({ page: 1, perPage: 100, filter: { search: 'EN-1001' } })).data.map((c) => c.id)).toEqual([HUDSON_CHAT]);
    expect((await errorOf(conversationsRepository.get(LOTUS_CHAT))).code).toBe('NOT_FOUND');
    expect((await errorOf(conversationsRepository.messages(LOTUS_CHAT, { page: 1 }))).code).toBe('NOT_FOUND');

    await conversationsRepository.markRead(ASSIGNED_CHAT);
    expect((await conversationsRepository.get(ASSIGNED_CHAT)).unread_count).toBe(0);

    await signIn(LOTUS_ADMIN);
    expect((await errorOf(conversationsRepository.get(HUDSON_CHAT))).code).toBe('NOT_FOUND');
    await signIn(SUPER_ADMIN);
    expect((await errorOf(conversationsRepository.list({ page: 1 }))).code).toBe('FORBIDDEN');
  });

  it('sends text and photos; rejects non-images by content; a retry with the same client id is not duplicated', async () => {
    await signIn(HUDSON_ADMIN);
    const sent = await conversationsRepository.send(HUDSON_CHAT, {
      body: 'A 2:00 PM start works. We will confirm shortly.',
      images: [new File([jpegBytes(1200, 900)], 'entrance.jpg', { type: 'image/jpeg' })],
      clientMessageId: '0c6f3f0e-1111-4c8a-9e1f-000000000001',
    });
    expect(sent.sender.role).toBe('agency_admin');
    expect(sent.attachments).toEqual([expect.objectContaining({ mime: 'image/jpeg', width: 1200, height: 900 })]);
    const replay = await conversationsRepository.send(HUDSON_CHAT, { body: 'A 2:00 PM start works. We will confirm shortly.', images: [], clientMessageId: '0c6f3f0e-1111-4c8a-9e1f-000000000001' });
    expect(replay.id).toBe(sent.id);
    const newest = await conversationsRepository.messages(HUDSON_CHAT, { page: 1, perPage: 5 });
    expect(newest.data[0]!.id).toBe(sent.id);
    expect(newest.meta.total).toBe(3);

    const renamed = await errorOf(conversationsRepository.send(HUDSON_CHAT, { body: '', images: [new File([PDF], 'care-plan.jpg', { type: 'image/jpeg' })], clientMessageId: crypto.randomUUID() }));
    expect(renamed.code).toBe('VALIDATION_ERROR');
    expect(renamed.fieldErrors.images).toEqual(['Only photos can be sent (JPEG, PNG, HEIC).']);
    const tooBig = await errorOf(conversationsRepository.send(HUDSON_CHAT, { body: '', images: [new File([jpegBytes(5000, 3000)], 'pano.jpg')], clientMessageId: crypto.randomUUID() }));
    expect(tooBig.fieldErrors.images).toEqual(['Photos can be up to 4096 px on the longest side.']);
    expect((await errorOf(conversationsRepository.send(HUDSON_CHAT, { body: '  ', images: [], clientMessageId: crypto.randomUUID() }))).fieldErrors.body).toEqual(['Write a message or add a photo.']);
  });

  it('a declined booking closes its chat (409); assigning a companion makes them join', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await errorOf(conversationsRepository.send(DECLINED_CHAT, { body: 'Hello', images: [], clientMessageId: crypto.randomUUID() }))).code).toBe('CONFLICT');

    // EN-1004 is confirmed without a companion: Daniel joins its chat when assigned.
    const booking = await agencyRepository.booking('1004');
    expect((await conversationsRepository.get(booking.conversation_id!)).participants.map((p) => p.role)).toEqual(['family', 'agency_admin']);
    await agencyRepository.assignCompanion('1004', { companion_id: '142', acknowledge_conflicts: false }, 'key-assign-chat');
    const chat = await conversationsRepository.get(booking.conversation_id!);
    expect(chat.booking_status).toBe('assigned');
    expect(chat.participants).toEqual(expect.arrayContaining([expect.objectContaining({ user_id: '142', role: 'companion', display_name: 'Daniel O.' })]));
  });
});
