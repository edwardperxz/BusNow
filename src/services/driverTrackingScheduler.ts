import { haversineDistanceMeters } from '../utils/geo';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';

export type DriverTrackerStatus = 'idle' | 'running' | 'backoff';

type TrackerLocation = {
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  /** Radio de incertidumbre del fix (m); el backend descarta los imprecisos. */
  accuracy?: number;
};

type SendLocationInput = {
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  accuracy?: number;
};

type TrackerOptions = {
  onError?: (error: unknown) => void;
  onStatusChange?: (status: DriverTrackerStatus) => void;
};

type QueueOptions = {
  sendImmediately?: boolean;
};

export class DriverTrackingScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private inFlight = false;
  private failureCount = 0;
  private latestLocation: TrackerLocation | null = null;
  private lastQueuedLocation: TrackerLocation | null = null;
  private status: DriverTrackerStatus = 'idle';

  constructor(
    private readonly sendLocation: (input: SendLocationInput) => Promise<void>,
    private readonly options?: TrackerOptions
  ) {}

  start() {
    if (this.running) {
      return;
    }

    this.running = true;
    this.failureCount = 0;
    this.setStatus('running');
    this.scheduleNext(this.withJitter(RUNTIME_CONFIG.tracking.updateIntervalMs));
  }

  stop() {
    this.running = false;
    this.failureCount = 0;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.inFlight = false;
    this.latestLocation = null;
    this.lastQueuedLocation = null;
    this.setStatus('idle');
  }

  queueLocation(location: TrackerLocation, queueOptions?: QueueOptions) {
    if (!this.shouldQueue(location)) {
      return;
    }

    this.latestLocation = location;
    this.lastQueuedLocation = location;

    if (this.running && queueOptions?.sendImmediately) {
      this.flush();
    }
  }

  getStatus(): DriverTrackerStatus {
    return this.status;
  }

  private shouldQueue(location: TrackerLocation): boolean {
    if (!this.lastQueuedLocation) {
      return true;
    }

    const distance = haversineDistanceMeters(this.lastQueuedLocation, location);
    return distance >= RUNTIME_CONFIG.tracking.minDistanceMeters;
  }

  private setStatus(nextStatus: DriverTrackerStatus) {
    if (this.status === nextStatus) {
      return;
    }

    this.status = nextStatus;
    this.options?.onStatusChange?.(nextStatus);
  }

  private scheduleNext(delayMs: number) {
    if (!this.running) {
      return;
    }

    if (this.timer) {
      clearTimeout(this.timer);
    }

    this.timer = setTimeout(() => {
      void this.flush();
    }, Math.max(0, delayMs));
  }

  private withJitter(baseMs: number): number {
    const jitterMax = RUNTIME_CONFIG.tracking.jitterMs;
    const jitter = Math.floor(Math.random() * jitterMax);
    return baseMs + jitter;
  }

  private getBackoffMs(): number {
    const base = RUNTIME_CONFIG.tracking.updateIntervalMs;
    const multiplier = Math.max(1, RUNTIME_CONFIG.tracking.backoff.multiplier);
    const capped = Math.min(
      base * Math.pow(multiplier, Math.max(0, this.failureCount - 1)),
      RUNTIME_CONFIG.tracking.backoff.maxIntervalMs
    );
    return this.withJitter(capped);
  }

  private async flush() {
    if (!this.running || this.inFlight) {
      return;
    }

    if (!this.latestLocation) {
      this.scheduleNext(this.withJitter(RUNTIME_CONFIG.tracking.updateIntervalMs));
      return;
    }

    const payload = { ...this.latestLocation };
    this.inFlight = true;

    try {
      await this.sendLocation(payload);
      this.failureCount = 0;
      this.setStatus('running');
      this.scheduleNext(this.withJitter(RUNTIME_CONFIG.tracking.updateIntervalMs));
    } catch (error) {
      this.failureCount += 1;
      this.setStatus('backoff');
      this.options?.onError?.(error);
      this.scheduleNext(this.getBackoffMs());
    } finally {
      this.inFlight = false;
    }
  }
}
