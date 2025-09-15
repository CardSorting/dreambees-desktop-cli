import { EventEmitter } from 'events';
import { Transform } from 'stream';
import { BandwidthConfig } from './types';

export class BandwidthManager extends EventEmitter {
  private maxBandwidth: number;
  private burstSize: number;
  private smoothingFactor: number;
  private throttlingEnabled: boolean;
  private currentBandwidth: number;
  private lastUpdate: number;
  private tokenBucket: number;

  constructor(maxBandwidth?: number, config: Partial<BandwidthConfig> = {}) {
    super();
    
    this.maxBandwidth = maxBandwidth || Infinity;
    this.burstSize = config.burstSize || this.maxBandwidth * 2; // 2 seconds of burst
    this.smoothingFactor = config.smoothingFactor || 0.1;
    this.throttlingEnabled = this.maxBandwidth !== Infinity;
    this.currentBandwidth = 0;
    this.lastUpdate = Date.now();
    this.tokenBucket = this.burstSize;

    if (this.isThrottlingEnabled()) {
      this.startBandwidthMonitoring();
    }
  }

  private startBandwidthMonitoring(): void {
    setInterval(() => {
      this.updateBandwidth();
    }, 1000); // Update every second
  }

  private updateBandwidth(): void {
    const now = Date.now();
    const elapsed = (now - this.lastUpdate) / 1000;
    
    // Refill token bucket
    const tokensToAdd = this.maxBandwidth * elapsed;
    this.tokenBucket = Math.min(this.burstSize, this.tokenBucket + tokensToAdd);
    
    this.lastUpdate = now;
    this.emit('bandwidthUpdate', {
      currentBandwidth: this.currentBandwidth,
      maxBandwidth: this.maxBandwidth,
      tokenBucket: this.tokenBucket,
      utilization: (this.currentBandwidth / this.maxBandwidth) * 100
    });
  }

  createThrottleStream(): Transform {
    if (!this.isThrottlingEnabled) {
      return new Transform({
        transform(chunk, encoding, callback) {
          callback(null, chunk);
        }
      });
    }

    return new Transform({
      transform: (chunk, encoding, callback) => {
        this.throttleChunk(chunk, callback);
      }
    });
  }

  private throttleChunk(chunk: Buffer, callback: Function): void {
    const chunkSize = chunk.length;
    
    if (chunkSize <= this.tokenBucket) {
      // We have enough tokens, send immediately
      this.tokenBucket -= chunkSize;
      this.currentBandwidth += chunkSize;
      callback(null, chunk);
    } else {
      // Need to wait for more tokens
      const delay = this.calculateDelay(chunkSize);
      
      setTimeout(() => {
        this.tokenBucket -= chunkSize;
        this.currentBandwidth += chunkSize;
        callback(null, chunk);
      }, delay);
    }
  }

  private calculateDelay(chunkSize: number): number {
    const tokensNeeded = chunkSize - this.tokenBucket;
    const timeToWait = (tokensNeeded / this.maxBandwidth) * 1000; // Convert to milliseconds
    return Math.max(0, timeToWait);
  }

  throttleStream(stream: any): any {
    if (!this.isThrottlingEnabled) {
      return stream;
    }

    const throttleStream = this.createThrottleStream();
    return stream.pipe(throttleStream);
  }

  setBandwidthLimit(maxBandwidth: number): void {
    this.maxBandwidth = maxBandwidth;
    this.throttlingEnabled = this.maxBandwidth !== Infinity;
    this.burstSize = this.maxBandwidth * 2;
    this.tokenBucket = this.burstSize;
    
    this.emit('bandwidthLimitChanged', maxBandwidth);
  }

  getBandwidthLimit(): number {
    return this.maxBandwidth;
  }

  getCurrentBandwidth(): number {
    return this.currentBandwidth;
  }

  getBandwidthUtilization(): number {
    return (this.currentBandwidth / this.maxBandwidth) * 100;
  }

  isThrottlingEnabled(): boolean {
    return this.throttlingEnabled;
  }

  pauseThrottling(): void {
    this.throttlingEnabled = false;
    this.emit('throttlingPaused');
  }

  resumeThrottling(): void {
    this.throttlingEnabled = true;
    this.emit('throttlingResumed');
  }

  getStats(): {
    maxBandwidth: number;
    currentBandwidth: number;
    utilization: number;
    tokenBucket: number;
    isThrottlingEnabled: boolean;
  } {
    return {
      maxBandwidth: this.maxBandwidth,
      currentBandwidth: this.currentBandwidth,
      utilization: this.getBandwidthUtilization(),
      tokenBucket: this.tokenBucket,
      isThrottlingEnabled: this.throttlingEnabled
    };
  }

  async shutdown(): Promise<void> {
    this.throttlingEnabled = false;
    this.emit('shutdown');
  }
}
