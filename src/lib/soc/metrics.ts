/** Process-local counters, shown by the admin health check. They reset when the server instance restarts. */
export const socMetrics = {
  generated: 0,
  enqueued: 0,
  skippedNotConfigured: 0,
  throttled: 0,
  droppedNoIp: 0,
  droppedInvalid: 0,
  droppedOverflow: 0,
  enqueueErrors: 0,
  flushes: 0,
  sent: 0,
  retried: 0,
  dead: 0,
  lastSuccessAt: null as string | null,
  lastFailureCode: null as string | null,
};
