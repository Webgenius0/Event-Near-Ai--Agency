/**
 * Shared dashboard UI (Phase 1C, TASK-044): Agency Dashboard now, Super Admin Dashboard in Phase 1D.
 * Figma reference frames: G-06 (overview), G-08 (list page), G-89 (tablet rail), G-92 (mobile drawer).
 */
export { Breadcrumb, BreadcrumbProvider, useBreadcrumb } from './breadcrumb';
export type { Crumb } from './breadcrumb';
export { DashboardShell } from './dashboard-shell';
export type { DashboardNavItem, DashboardShellProps } from './dashboard-shell';
export { BarChart, DonutChart, LineChart } from './charts';
export type { BarDatum, DonutDatum, LinePoint } from './charts';
export { ConfirmDialog } from './confirm-dialog';
export type { ConfirmDialogProps } from './confirm-dialog';
export { RowMenu } from './row-menu';
export type { RowMenuItem } from './row-menu';
export { InitialsAvatar, initialsOf } from './initials-avatar';
export { LanguageSwitch } from './language-switch';
export { PersonAvatar } from './person-avatar';
export { AlertBanner, FilterBar, InfoBanner, PageHeader, Pagination, SectionCard, StatCard, UnderlineTabs, pageList } from './page-parts';
export type { StatTrend, UnderlineTab } from './page-parts';
export { UserMenu } from './user-menu';
export type { UserMenuProps } from './user-menu';
