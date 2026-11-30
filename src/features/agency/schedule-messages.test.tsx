import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '@/mocks/db';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { PDF, jpegBytes } from '@/test/images';
import { renderWithProviders } from '@/test/render';
import { BookingDetails } from './bookings/booking-details';
import { ConversationThread } from './messages/conversation-thread';
import { MessagesPage } from './messages/messages-page';
import { SchedulePage } from './schedule/schedule-page';

const HARLEM_ADMIN = 'denise.carter@harlemhearth.example';
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
});

describe('G-50–G-56 schedule', () => {
  it('week view renders in ET even when the browser is in Tokyo', async () => {
    process.env.TZ = 'Asia/Tokyo'; // EN-1006 (Nov 18 20:00Z) is already Nov 19 05:00 there
    expect(new Date('2026-11-18T20:00:00Z').getDate()).toBe(19);
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<SchedulePage />);
    expect(await screen.findByText(/Sun, Nov 15 – Sat, Nov 21/)).toBeInTheDocument();
    const wednesday = await screen.findByRole('region', { name: 'Wed, Nov 18' });
    expect(within(wednesday).getByRole('button', { name: /3:00–4:30 PM.*W\. Chen · Reading, puzzles & reminiscence/ })).toBeInTheDocument();
    const thursday = screen.getByRole('region', { name: 'Thu, Nov 19' });
    expect(within(thursday).queryByRole('button', { name: /W\. Chen · Reading, puzzles & reminiscence/ })).not.toBeInTheDocument();
  });

  it('month view → day view: shows day timeline, Unassigned today and Companions working; never leaks other agencies', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SchedulePage />);
    await user.click(await screen.findByRole('button', { name: 'Month' }));
    expect(await screen.findByText(/November 2026 · New York time \(ET\)/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Visits by day' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Wed, Nov 18: \d+ visits?\. Open day view$/ }));

    expect(await screen.findByRole('heading', { name: 'Unassigned today' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Companions working' })).toBeInTheDocument();
    expect(screen.queryByText(/Lotus/)).not.toBeInTheDocument();
  });

  it('assign from the calendar with the chosen companion shows the conflict warning (G-55, G-56)', async () => {
    await signIn(HUDSON_ADMIN);
    // Daniel blocks Sat Nov 21 8:00–10:00 AM ET, during EN-1004 (9:00 AM–12:00 PM ET, confirmed, no companion).
    getDb().availabilityBlocks['142']!.push({ id: 'test-block', type: 'blocked', starts_at: '2026-11-21T13:00:00Z', ends_at: '2026-11-21T15:00:00Z', note: 'Family visit' });
    const user = userEvent.setup();
    renderWithProviders(<SchedulePage />);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Companion' }), await screen.findByRole('option', { name: 'Daniel Okafor' }));
    // G-53 companion schedule header
    expect(await screen.findByRole('heading', { name: 'Daniel Okafor · schedule' })).toBeInTheDocument();
    expect(screen.queryByText(/Family visit/)).not.toBeInTheDocument(); // the reason stays private

    // Switch back to all companions, open Day view and advance to Sat Nov 21
    await user.selectOptions(screen.getByRole('combobox', { name: 'Companion' }), '');
    await user.click(screen.getByRole('button', { name: 'Day' }));
    for (let i = 0; i < 4; i += 1) await user.click(screen.getByRole('button', { name: 'Next day' }));

    const unassignedSection = screen.getByRole('heading', { name: 'Unassigned today' }).closest('section')!;
    const assignItem = await within(unassignedSection).findByRole('button', { name: /Light housekeeping & meal prep help/ });
    await user.click(assignItem);

    const drawer = await screen.findByRole('dialog', { name: 'Assign companion' });
    await user.click(within(drawer).getByRole('radio', { name: /Daniel Okafor/ }));
    expect(await within(drawer).findByText('Daniel Okafor has a scheduling conflict at this time.')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Assign Daniel' }));

    // G-56 conflict modal opens
    const conflictModal = await screen.findByRole('dialog', { name: 'Assign anyway?' });
    await user.click(within(conflictModal).getByRole('button', { name: 'Choose another companion' }));

    const reopenedDrawer = await screen.findByRole('dialog', { name: 'Assign companion' });
    await user.click(within(reopenedDrawer).getByRole('radio', { name: /Rosa Delgado/ }));
    await user.click(within(reopenedDrawer).getByRole('button', { name: 'Assign Rosa' }));
    expect(await screen.findByText('Rosa D. assigned to EN-1004.')).toBeInTheDocument();
  });

  it('new agency: empty state; failure: error with retry', async () => {
    await signIn(HARLEM_ADMIN);
    renderWithProviders(<SchedulePage />);
    expect(await screen.findByText('No visits this week')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Today' }).length).toBe(2);
  });

  it('error state', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ errorRate: 1 });
    renderWithProviders(<SchedulePage />);
    expect((await screen.findAllByText("We couldn't load this page", {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  });

  it('简中', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<SchedulePage />, { locale: 'zh-Hans' });
    expect(await screen.findByRole('heading', { name: '日程' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '周' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('region', { name: '11月18日 周三' })).toBeInTheDocument();
  });
});

describe('G-57–G-61 messaging', () => {
  it('lists booking chats with unread counts and searches on the server', async () => {
    await signIn(HUDSON_ADMIN);
    getDb().readMarkers['9006']!['101'] = '2026-11-17T01:00:00Z';
    const user = userEvent.setup();
    renderWithProviders(<MessagesPage />);
    const chat = await screen.findByRole('link', { name: /Grace Chen.*2 unread messages.*EN-1006/ });
    expect(chat).toHaveAttribute('href', '/agency/messages/9006');
    expect(within(chat).getByText(/with Mei L\./)).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Search conversations' }), 'EN-1007');
    await waitFor(() => expect(screen.queryByRole('link', { name: /EN-1006/ })).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: /Robert Feinberg.*EN-1007/ })).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox', { name: 'Search conversations' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search conversations' }), 'Nobody Here');
    expect(await screen.findByText('No conversations match')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: /EN-1006/ })).toBeInTheDocument();
  });

  it('new agency: no conversations yet', async () => {
    await signIn(HARLEM_ADMIN);
    renderWithProviders(<MessagesPage />);
    expect((await screen.findAllByText('No conversations yet')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('A conversation starts with each booking.').length).toBeGreaterThan(0);
  });

  it('thread after the companion joined: divider, photos, reply (G-59–G-61)', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ConversationThread conversationId="9006" />);
    expect(await screen.findByRole('heading', { name: 'Grace Chen · EN-1006' })).toBeInTheDocument();
    expect(await screen.findByText(/^Mei L\. joined the conversation · /)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Photo 1 from Grace Chen' })).toBeInTheDocument();
    expect(screen.getByText('This is the side entrance on 84th Street — the main door is under renovation.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Write a message or add a photo.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'Thank you, Grace. Mei will use the side entrance.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Thank you, Grace. Mei will use the side entrance.')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('images only: a renamed PDF is rejected, a photo is sent', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ConversationThread conversationId="9001" />);
    const picker = await screen.findByLabelText('Add photos', { selector: 'input' });
    await user.upload(picker, new File([PDF], 'care-plan.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Only photos can be sent (JPEG, PNG, HEIC).', { selector: '[role="alert"]' })).toBeInTheDocument();

    await user.upload(picker, new File([jpegBytes(1200, 900)], 'lobby.jpg', { type: 'image/jpeg' }));
    const selected = await screen.findByRole('list', { name: 'Photos to send' });
    expect(within(selected).getByRole('button', { name: 'Remove lobby.jpg' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('img', { name: 'Photo 1 from Olivia Hartman' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Photos to send' })).not.toBeInTheDocument();
  });

  it('closed chat is read-only; another agency’s chat is Not found', async () => {
    await signIn(HUDSON_ADMIN);
    const view = renderWithProviders(<ConversationThread conversationId="9017" />);
    expect(await screen.findByText('This conversation is closed because the booking is Declined. You can still read it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
    view.unmount();

    renderWithProviders(<ConversationThread conversationId="9026" />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText(/Lotus/)).not.toBeInTheDocument();
  });

  it('booking details link to the booking chat', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<BookingDetails bookingId="1001" />);
    expect(await screen.findByRole('link', { name: 'Message' })).toHaveAttribute('href', '/agency/messages/9001');
  });
});
