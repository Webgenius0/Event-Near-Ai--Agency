import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { AppResetLinkFallback, InvitationLinkFallback } from './app-link-fallback';

const STORES = { appStore: 'https://apps.apple.com/', googlePlay: 'https://play.google.com/store/apps' };
const NO_STORES = { appStore: null, googlePlay: null };

function storeLinks() {
  return screen.queryAllByRole('link', { name: /App Store|Google Play/ });
}

describe('BUG-005 app-link fallback (NFR-21)', () => {
  it('valid invitation: agency name, masked email, app link and both store links (no referrer)', async () => {
    renderWithProviders(<InvitationLinkFallback token="demo-invite-hudson-jordan-valid" stores={STORES} />);
    expect(screen.getByRole('heading', { name: 'Open in the Compeni AI app' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('Hudson Care Companions invited you to join Compeni AI as a companion')).toBeInTheDocument();
    expect(screen.getByText(/The invitation is for j\*\*\*@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Compeni AI app' })).toHaveAttribute('href', 'evernear://app/auth/invite/demo-invite-hudson-jordan-valid');
    const stores = storeLinks();
    expect(stores.map((a) => a.getAttribute('href'))).toEqual([STORES.appStore, STORES.googlePlay]);
    for (const a of stores) expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('existing companion account: accept in the app under My agencies', async () => {
    renderWithProviders(<InvitationLinkFallback token="demo-invite-lotus-rosa-existing" stores={STORES} />);
    expect(await screen.findByText('Lotus Bridge Companions invited you to work with them')).toBeInTheDocument();
    expect(screen.getByText(/accept the invitation under My agencies/)).toBeInTheDocument();
  });

  it('expired invitation names the agency to ask for a new one', async () => {
    renderWithProviders(<InvitationLinkFallback token="demo-invite-hudson-marisol-expired" stores={STORES} />);
    expect(await screen.findByText('This invitation from Hudson Care Companions has expired')).toBeInTheDocument();
  });

  it('withdrawn, unknown and too-short tokens all read as an invalid link, never naming an agency', async () => {
    for (const token of ['demo-invite-hudson-bianca-revoked', 'rosa-demo-invitation-token', 'short']) {
      const { unmount } = renderWithProviders(<InvitationLinkFallback token={token} stores={STORES} />);
      expect(await screen.findByText("This invitation link isn't valid")).toBeInTheDocument();
      expect(screen.queryByText(/Hudson Care Companions/)).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Open in the Compeni AI app' })).toBeInTheDocument();
      unmount();
    }
  });

  it('no store URLs configured: store links stay hidden (NFR-25), a sentence explains', () => {
    renderWithProviders(<InvitationLinkFallback token="short" stores={NO_STORES} />);
    expect(storeLinks()).toHaveLength(0);
    expect(screen.getByText(/will be in the App Store and Google Play soon/)).toBeInTheDocument();
  });

  it('app reset link: same token + email in the app scheme', () => {
    renderWithProviders(<AppResetLinkFallback token="demo-reset-token" email="grace.chen@example.com" stores={STORES} />);
    expect(screen.getByText('This link sets a new password for grace.chen@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Compeni AI app' })).toHaveAttribute(
      'href',
      'evernear://app/auth/reset-password?token=demo-reset-token&email=grace.chen%40example.com',
    );
    expect(storeLinks()).toHaveLength(2);
  });

  it('app reset link without token or email is incomplete', () => {
    renderWithProviders(<AppResetLinkFallback token={null} email="grace.chen@example.com" stores={STORES} />);
    expect(screen.getByText('This reset link is incomplete')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Compeni AI app' })).toHaveAttribute('href', 'evernear://app/auth/reset-password');
  });

  it('简中', async () => {
    renderWithProviders(<InvitationLinkFallback token="demo-invite-hudson-jordan-valid" stores={STORES} />, { locale: 'zh-Hans' });
    expect(screen.getByRole('heading', { name: '在 Compeni AI 应用中打开' })).toBeInTheDocument();
    expect(await screen.findByText('Hudson Care Companions 邀请您成为 Compeni AI 陪伴员')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '在 App Store 下载' })).toBeInTheDocument();
  });
});
