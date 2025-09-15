import { EventEmitter } from 'events';
import { UploadProgress, UploadOptions } from '../api/dreambees-api';
import { 
  UploadResult, 
  UploadSession, 
  UploadManagerConfig 
} from './types';
import { StreamManager } from './StreamManager';
import { WorkerPool } from './WorkerPool';
import { UploadCoordinator } from './UploadCoordinator';
import { BandwidthManager } from './BandwidthManager';
import { RetryManager } from './RetryManager';

export class UploadManager extends EventEmitter {
  private sessions: Map<string, UploadSession> = new Map();
  private streamManager: StreamManager;
  private workerPool: WorkerPool;
  private uploadCoordinator: UploadCoordinator;
  private bandwidthManager: BandwidthManager;
  private retryManager: RetryManager;
  private config: UploadManagerConfig;

  constructor(config: Partial<UploadManagerConfig> = {}) {
    super();
    
    this.config = {
      maxConcurrentUploads: 3,
      maxWorkersPerUpload: 4, // Workers for background tasks
      bufferSize: 5 * 1024 * 1024, // 5MB for internal processing only
      retryAttempts: 3,
      retryDelay: 1000,
      enableCompression: true,
      compressionLevel: 6,
      ...config
    };

    this.streamManager = new StreamManager(this.config);
    this.workerPool = new WorkerPool(this.config.maxWorkersPerUpload);
    this.uploadCoordinator = new UploadCoordinator(this.config);
    this.bandwidthManager = new BandwidthManager(this.config.bandwidthLimit);
    this.retryManager = new RetryManager(this.config.retryAttempts, this.config.retryDelay);

    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.streamManager.on('progress', (sessionId: string, progress: UploadProgress) => {
      this.updateSessionProgress(sessionId, progress);
    });

    this.streamManager.on('error', (sessionId: string, error: Error) => {
      this.handleStreamError(sessionId, error);
    });

    this.workerPool.on('workerComplete', (workerId: string, result: any) => {
      this.handleWorkerComplete(workerId, result);
    });

    this.workerPool.on('workerError', (workerId: string, error: Error) => {
      this.handleWorkerError(workerId, error);
    });

    this.retryManager.on('retry', (sessionId: string) => {
      this.retryUpload(sessionId);
    });
  }

  async uploadFile(options: UploadOptions): Promise<UploadResult> {
    const sessionId = this.generateSessionId();
    
    const session: UploadSession = {
      id: sessionId,
      filePath: options.filePath,
      options,
      startTime: Date.now(),
      status: 'pending',
      progress: {
        loaded: 0,
        total: 0,
        percentage: 0
      },
      workers: [],
      retryCount: 0
    };

    this.sessions.set(sessionId, session);
    this.emit('sessionCreated', session);

    try {
      // Check if we can start this upload
      if (this.getActiveSessions().length >= this.config.maxConcurrentUploads) {
        this.emit('sessionQueued', session);
        await this.waitForSlot();
      }

      return await this.executeUpload(session);
    } catch (error) {
      session.status = 'failed';
      session.error = error instanceof Error ? error.message : 'Unknown error';
      this.emit('sessionFailed', session, error);
      throw error;
    }
  }

  private async executeUpload(session: UploadSession): Promise<UploadResult> {
    session.status = 'active';
    this.emit('sessionStarted', session);

    try {
      // Get file stats
      const fs = await import('fs-extra');
      const stats = await fs.stat(session.filePath);
      session.progress.total = stats.size;

      // Initialize stream manager for this session
      await this.streamManager.initializeSession(session.id, session.filePath, {
        bufferSize: this.config.bufferSize,
        enableCompression: this.config.enableCompression,
        compressionLevel: this.config.compressionLevel
      });

      // Allocate workers for this upload
      const workers = await this.workerPool.allocateWorkers(this.config.maxWorkersPerUpload);
      session.workers = workers.map((w: any) => w.id);

      // Start parallel streaming
      const result = await this.uploadCoordinator.coordinateUpload(session, {
        streamManager: this.streamManager,
        workerPool: this.workerPool,
        bandwidthManager: this.bandwidthManager
      });

      session.status = 'completed';
      this.emit('sessionCompleted', session, result);

      // Cleanup
      await this.cleanupSession(session.id);
      
      return result;
    } catch (error) {
      session.status = 'failed';
      session.error = error instanceof Error ? error.message : 'Unknown error';
      this.emit('sessionFailed', session, error);

      // Attempt retry if configured
      if (session.retryCount < this.config.retryAttempts) {
        this.retryManager.scheduleRetry(session.id);
      }

      throw error;
    }
  }

  private async retryUpload(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.retryCount++;
    session.status = 'pending';
    session.error = undefined;

    this.emit('sessionRetrying', session);

    try {
      await this.executeUpload(session);
    } catch (error) {
      if (session.retryCount >= this.config.retryAttempts) {
        session.status = 'failed';
        this.emit('sessionFailed', session, error);
      }
    }
  }

  private updateSessionProgress(sessionId: string, progress: UploadProgress): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.progress = progress;
      this.emit('progress', sessionId, progress);
    }
  }

  private handleStreamError(sessionId: string, error: Error): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.status = 'failed';
      session.error = error.message;
      this.emit('error', sessionId, error);
    }
  }

  private handleWorkerComplete(workerId: string, result: any): void {
    // Find session using this worker
    for (const session of Array.from(this.sessions.values())) {
      if (session.workers.includes(workerId)) {
        this.emit('workerComplete', session.id, workerId, result);
        break;
      }
    }
  }

  private handleWorkerError(workerId: string, error: Error): void {
    // Find session using this worker
    for (const session of Array.from(this.sessions.values())) {
      if (session.workers.includes(workerId)) {
        this.emit('workerError', session.id, workerId, error);
        break;
      }
    }
  }

  private async waitForSlot(): Promise<void> {
    return new Promise((resolve) => {
      const checkSlot = () => {
        if (this.getActiveSessions().length < this.config.maxConcurrentUploads) {
          resolve();
        } else {
          setTimeout(checkSlot, 100);
        }
      };
      checkSlot();
    });
  }

  private async cleanupSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    // Release workers
    await this.workerPool.releaseWorkers(session.workers);

    // Cleanup stream manager
    await this.streamManager.cleanupSession(sessionId);

    // Remove session
    this.sessions.delete(sessionId);
  }

  private getActiveSessions(): UploadSession[] {
    return Array.from(this.sessions.values()).filter(s => s.status === 'active');
  }

  private generateSessionId(): string {
    return `upload_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Public methods for monitoring and control
  getSessions(): UploadSession[] {
    return Array.from(this.sessions.values());
  }

  getSession(sessionId: string): UploadSession | undefined {
    return this.sessions.get(sessionId);
  }

  async pauseSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session && session.status === 'active') {
      session.status = 'paused';
      await this.streamManager.pauseSession(sessionId);
      this.emit('sessionPaused', session);
    }
  }

  async resumeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session && session.status === 'paused') {
      session.status = 'active';
      await this.streamManager.resumeSession(sessionId);
      this.emit('sessionResumed', session);
    }
  }

  async cancelSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.status = 'cancelled';
      await this.cleanupSession(sessionId);
      this.emit('sessionCancelled', session);
    }
  }

  async shutdown(): Promise<void> {
    // Cancel all active sessions
    for (const session of Array.from(this.sessions.values())) {
      if (session.status === 'active' || session.status === 'pending') {
        await this.cancelSession(session.id);
      }
    }

    // Shutdown components
    await this.streamManager.shutdown();
    await this.workerPool.shutdown();
    await this.bandwidthManager.shutdown();
  }
}
