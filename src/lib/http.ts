import axios from "axios";
import { setTimeout as wait } from "timers/promises";

export const http = axios.create({
  timeout: 15_000,
  headers: {
    "User-Agent": "eddington-cli/0.1.0 (mailto:eddington-cli@example.com)",
  },
});

http.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error)) return Promise.reject(error);

  const config = error.config as (typeof error.config & { _retryCount?: number });
  if (!config) return Promise.reject(error);

  config._retryCount = (config._retryCount ?? 0) + 1;

  const status = error.response?.status;
  const shouldRetry = config._retryCount <= 3 && (status === 429 || (status !== undefined && status >= 500));

  if (shouldRetry) {
    const base = 1000 * 2 ** config._retryCount;
    const retryAfter = parseInt(String(error.response?.headers?.["retry-after"] ?? "0")) * 1000;
    const delay = Math.min(Math.max(base, retryAfter), 30_000);
    await wait(delay);
    return http(config);
  }

  return Promise.reject(error);
});
