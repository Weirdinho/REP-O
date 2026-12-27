/**
 * PostHog log export (OpenTelemetry OTLP). Does nothing unless POSTHOG_KEY is set.
 *
 * Only lines written through `serverLog` are exported. The app's existing console output and loggers are not
 * connected to this exporter. Never pass secrets, request bodies or user data as attributes.
 */
import { SeverityNumber, type AnyValueMap, type Logger } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { isProduction, telemetryConfig } from './config.ts';

let provider: LoggerProvider | null = null;
let logger: Logger | null = null;
let initialised = false;

/** Builds the exporter once. Never throws and never waits on the network, so it cannot hold up boot. */
export function initPostHogLogs(): boolean {
  if (initialised) return logger !== null;
  initialised = true;
  const key = telemetryConfig.posthogKey;
  if (!key) {
    if (!isProduction) {
      console.warn(
        'POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once POSTHOG_KEY is configured'
      );
    }
    return false;
  }
  try {
    const host = telemetryConfig.posthogHost.replace(/\/+$/, '');
    provider = new LoggerProvider({
      resource: resourceFromAttributes({
        'service.name': 'repwise-server',
        'deployment.environment': telemetryConfig.environment,
        ...(telemetryConfig.release ? { 'service.version': telemetryConfig.release } : {}),
      }),
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: `${host}/i/v1/logs`,
            headers: { Authorization: `Bearer ${key}` },
          }),
        }),
      ],
    });
    // Taken from the provider we built, not the global `logs` API, which can be a no-op.
    logger = provider.getLogger('repwise-server');
    return true;
  } catch (err) {
    console.warn('PostHog log export could not start:', String((err as Error)?.message ?? err));
    provider = null;
    logger = null;
    return false;
  }
}

type Level = 'info' | 'warn' | 'error';
const SEVERITY: Record<Level, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

function emit(level: Level, body: string, attributes?: AnyValueMap): void {
  if (!logger) return;
  try {
    logger.emit({ severityNumber: SEVERITY[level], severityText: level.toUpperCase(), body, attributes });
  } catch {
    // Logging must never affect the app's own work.
  }
}

/** Dedicated logger for lines exported to PostHog. */
export const serverLog = {
  info: (body: string, attributes?: AnyValueMap) => emit('info', body, attributes),
  warn: (body: string, attributes?: AnyValueMap) => emit('warn', body, attributes),
  error: (body: string, attributes?: AnyValueMap) => emit('error', body, attributes),
};

/** Flushes buffered lines. Call at shutdown only; the wait is short and errors are swallowed. */
export async function shutdownPostHogLogs(timeoutMs = 3000): Promise<void> {
  if (!provider) return;
  const p = provider;
  provider = null;
  logger = null;
  await Promise.race([p.shutdown().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
