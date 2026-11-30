import { fallbackHandler } from '../engine';
import { agencyHandlers } from './agency';
import { agencyBookingHandlers } from './agency-bookings';
import { agencyPaymentHandlers } from './agency-payments';
import { agencyScheduleHandlers } from './agency-schedule';
import { agencyServiceHandlers } from './agency-services';
import { authHandlers } from './auth';
import { conversationHandlers } from './conversations';
import { bookingHandlers } from './bookings';
import { meHandlers } from './me';

/** Order matters: dedicated handlers first, the contract-wide fallback last. Feature tasks add theirs here. */
export const handlers = [...authHandlers, ...meHandlers, ...bookingHandlers, ...agencyHandlers, ...agencyServiceHandlers, ...agencyBookingHandlers, ...agencyScheduleHandlers, ...agencyPaymentHandlers, ...conversationHandlers, fallbackHandler];
