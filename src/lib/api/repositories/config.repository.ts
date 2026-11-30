import { apiClient } from '../client';
import type { AppConfig } from '../types';

export interface ConfigRepository {
  get(): Promise<AppConfig>;
}

export const configRepository: ConfigRepository = {
  get: () => apiClient.get<AppConfig>('/app-config'),
};
