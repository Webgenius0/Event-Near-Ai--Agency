import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as React from 'react';
import { describe, expect, it } from 'vitest';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { MessagesPage } from './messages/messages-page';
import { PaymentsPage } from './payments/payments-page';
import { ReportsPage } from './reports/reports-page';

/** BUG-164 (axe aria-valid-attr-value): the selected tab's aria-controls must name a tab panel on the page. */
async function expectSelectedTabControlsPanel() {
  const selected = (await screen.findAllByRole('tab')).find((tab) => tab.getAttribute('aria-selected') === 'true')!;
  const panelId = selected.getAttribute('aria-controls')!;
  const panel = document.getElementById(panelId);
  expect(panel, `#${panelId}`).not.toBeNull();
  expect(panel).toHaveAttribute('role', 'tabpanel');
  expect(panel).toHaveAttribute('aria-labelledby', selected.id);
}

const pages: [string, React.ReactElement, string][] = [
  ['Payments', <PaymentsPage key="p" />, 'Summary'],
  ['Reports', <ReportsPage key="r" />, 'Services'],
  ['Messages', <MessagesPage key="m" />, 'Companions'],
];

describe('BUG-164 UnderlineTabs panels', () => {
  it.each(pages)('%s: the selected tab controls a tab panel, also after switching tabs', async (_name, page, otherTab) => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(page);
    await expectSelectedTabControlsPanel();
    await userEvent.setup().click(await screen.findByRole('tab', { name: new RegExp(`^${otherTab}`) }));
    await expectSelectedTabControlsPanel();
  });
});
