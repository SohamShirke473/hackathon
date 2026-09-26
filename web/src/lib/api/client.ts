/**
 * The plans API the app talks to.
 *
 * Real backend by default (`VITE_API_URL`). Set `VITE_USE_MOCK_API=true` in
 * `web/.env` to use the in-browser mock with sample data instead.
 */

import { env } from '@/env.ts';
import type { PlansApi } from './client-types.ts';
import { httpPlansApi } from './http-client.ts';
import { mockPlansApi } from './mock/mock-api.ts';

export const plansApi: PlansApi = env.VITE_USE_MOCK_API ? mockPlansApi : httpPlansApi;

export { ApiRequestError, type PlansApi } from './client-types.ts';
