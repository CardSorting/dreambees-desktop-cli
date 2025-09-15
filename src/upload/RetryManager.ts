import { EventEmitter } from 'events';
import { RetryConfig, RetryAttempt } from './types';

export class RetryManager extends EventEmitter {
  private retryQueue: Map<string, RetryAttempt> = new Map();
  private retryTimers: Map<string, NodeJS.Timeout> = new Map();
  private config: RetryConfig;

  constructor(
    maxAttempts: number = 3, 
    baseDelay: number = 1000, 
    config: Partial<RetryConfig> = {}
  ) {
    super();
    
    this.config = {
      maxAttempts,
      baseDelay,
      maxDelay: config.maxDelay || 30000, // 30 seconds max
      backoffMultiplier: config.backoffMultiplier || 2,
      jitter: config.jitter !== false, // Default to true
      ...config
    };
  }

  scheduleRetry(sessionId: string, error?: Error): void {
    const existingAttempt = this.retryQueue.get(sessionId);
    const attempt = existingAttempt ? existingAttempt.attempt + 1 : 1;

    if (attempt > this.config.maxAttempts) {
      this.emit('maxRetriesExceeded', sessionId, attempt, error);
      return;
    }

    const delay = this.calculateDelay(attempt);
    const nextRetryTime = Date.now() + delay;

    const retryAttempt: RetryAttempt = {
      sessionId,
      attempt,
      nextRetryTime,
      error,
      config: this.config
    };

    this.retryQueue.set(sessionId, retryAttempt);

    // Clear existing timer if any
    const existingTimer = this.retryTimers.get(sessionId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Schedule retry
    const timer = setTimeout(() => {
      this.executeRetry(sessionId);
    }, delay);

    this.retryTimers.set(sessionId, timer);

    this.emit('retryScheduled', {
      sessionId,
      attempt,
      delay,
      nextRetryTime,
      error
    });
  }

  private calculateDelay(attempt: number): number {
    // Exponential backoff with jitter
    let delay = this.config.baseDelay * Math.pow(this.config.backoffMultiplier, attempt - 1);
    
    // Cap at max delay
    delay = Math.min(delay, this.config.maxDelay);
    
    // Add jitter to prevent thundering herd
    if (this.config.jitter) {
      const jitterRange = delay * 0.1; // 10% jitter
      const jitter = (Math.random() - 0.5) * 2 * jitterRange;
      delay += jitter;
    }
    
    return Math.max(0, delay);
  }

  private executeRetry(sessionId: string): void {
    const retryAttempt = this.retryQueue.get(sessionId);
    if (!retryAttempt) {
      return;
    }

    // Clean up
    this.retryQueue.delete(sessionId);
    this.retryTimers.delete(sessionId);

    this.emit('retry', sessionId, retryAttempt.attempt);
  }

  cancelRetry(sessionId: string): void {
    const timer = this.retryTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.retryTimers.delete(sessionId);
    }

    const retryAttempt = this.retryQueue.get(sessionId);
    if (retryAttempt) {
      this.retryQueue.delete(sessionId);
      this.emit('retryCancelled', sessionId, retryAttempt.attempt);
    }
  }

  getRetryInfo(sessionId: string): RetryAttempt | undefined {
    return this.retryQueue.get(sessionId);
  }

  getAllRetries(): RetryAttempt[] {
    return Array.from(this.retryQueue.values());
  }

  getRetryStats(): {
    pendingRetries: number;
    nextRetryTime?: number;
    averageDelay: number;
  } {
    const retries = this.getAllRetries();
    const now = Date.now();
    
    const nextRetryTime = retries.length > 0 
      ? Math.min(...retries.map(r => r.nextRetryTime))
      : undefined;
    
    const averageDelay = retries.length > 0
      ? retries.reduce((sum, r) => sum + (r.nextRetryTime - now), 0) / retries.length
      : 0;

    return {
      pendingRetries: retries.length,
      nextRetryTime,
      averageDelay: Math.max(0, averageDelay)
    };
  }

  updateConfig(newConfig: Partial<RetryConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.emit('configUpdated', this.config);
  }

  getConfig(): RetryConfig {
    return { ...this.config };
  }

  clearAllRetries(): void {
    // Clear all timers
    for (const timer of Array.from(this.retryTimers.values())) {
      clearTimeout(timer);
    }
    
    this.retryTimers.clear();
    this.retryQueue.clear();
    
    this.emit('allRetriesCleared');
  }

  async shutdown(): Promise<void> {
    this.clearAllRetries();
    this.emit('shutdown');
  }
}
