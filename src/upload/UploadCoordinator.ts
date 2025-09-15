import { EventEmitter } from 'events';
import { StreamManager } from './StreamManager';
import { WorkerPool } from './WorkerPool';
import { BandwidthManager } from './BandwidthManager';
import { 
  UploadSession, 
  UploadResult, 
  CoordinationConfig, 
  UploadContext 
} from './types';
import FormData from 'form-data';
import axios, { AxiosInstance } from 'axios';

export class UploadCoordinator extends EventEmitter {
  private config: CoordinationConfig;
  private activeUploads: Map<string, any> = new Map();

  constructor(config: CoordinationConfig) {
    super();
    this.config = config;
  }

  async coordinateUpload(session: UploadSession, context: UploadContext): Promise<UploadResult> {
    const uploadId = `upload_${session.id}`;
    
    try {
      // Initialize upload context
      const uploadContext = {
        session,
        context,
        startTime: Date.now(),
        progress: {
          loaded: 0,
          total: session.progress.total,
          percentage: 0
        },
        streams: [],
        workers: [],
        completedStreams: 0,
        totalStreams: 0
      };

      this.activeUploads.set(uploadId, uploadContext);

      // Determine optimal strategy based on file size
      const strategy = this.determineUploadStrategy(session.progress.total);
      
      let result: UploadResult;
      switch (strategy) {
        case 'single-stream':
          result = await this.executeSingleStreamUpload(uploadContext);
          break;
        case 'multi-stream':
          result = await this.executeMultiStreamUpload(uploadContext);
          break;
        default:
          throw new Error(`Unknown upload strategy: ${strategy}`);
      }

      this.activeUploads.delete(uploadId);
      return result;
    } catch (error) {
      this.activeUploads.delete(uploadId);
      throw error;
    }
  }

  private determineUploadStrategy(fileSize: number): 'single-stream' | 'multi-stream' {
    if (fileSize < 50 * 1024 * 1024) { // < 50MB
      return 'single-stream';
    } else {
      return 'multi-stream';
    }
  }

  private async executeSingleStreamUpload(uploadContext: any): Promise<UploadResult> {
    const { session, context } = uploadContext;
    
    // Create single stream
    const stream = context.streamManager.createFileStream(session.id);
    uploadContext.streams.push(stream);

    // Create form data
    const formData = new FormData();
    formData.append('appName', session.options.appName);
    formData.append('version', session.options.version);
    formData.append('platform', session.options.platform);
    formData.append('enableCompression', this.config.enableCompression.toString());
    
    if (session.options.releaseNotes) {
      formData.append('releaseNotes', session.options.releaseNotes);
    }

    formData.append('file', stream, {
      filename: session.options.filePath.split('/').pop(),
      contentType: this.config.enableCompression ? 'application/gzip' : 'application/octet-stream'
    });

    // Execute upload with bandwidth management
    return await this.executeUploadWithBandwidthControl(formData, session, context);
  }

  private async executeMultiStreamUpload(uploadContext: any): Promise<UploadResult> {
    const { session, context } = uploadContext;
    
    // For large files, use single stream but with parallel background processing
    const stream = context.streamManager.createFileStream(session.id);
    uploadContext.streams = [stream];

    // Start parallel background tasks using workers
    const backgroundTasks = this.startBackgroundTasks(session, context);

    // Create form data for single stream upload
    const formData = new FormData();
    formData.append('appName', session.options.appName);
    formData.append('version', session.options.version);
    formData.append('platform', session.options.platform);
    formData.append('enableCompression', this.config.enableCompression.toString());
    
    if (session.options.releaseNotes) {
      formData.append('releaseNotes', session.options.releaseNotes);
    }

    formData.append('file', stream, {
      filename: session.options.filePath.split('/').pop(),
      contentType: this.config.enableCompression ? 'application/gzip' : 'application/octet-stream'
    });

    // Execute upload with bandwidth control
    const result = await this.executeUploadWithBandwidthControl(formData, session, context);
    
    // Wait for background tasks to complete
    await Promise.all(backgroundTasks);
    
    return result;
  }

  private startBackgroundTasks(session: UploadSession, context: UploadContext): Promise<any>[] {
    const tasks: Promise<any>[] = [];
    
    // Task 1: Calculate file hash in parallel
    const hashTask = context.workerPool.executeTask({
      id: `hash_${session.id}`,
      type: 'hash',
      data: {
        filePath: session.filePath,
        algorithm: 'sha256'
      },
      priority: 1,
      sessionId: session.id
    });
    tasks.push(hashTask);

    // Task 2: Validate file integrity
    const validateTask = hashTask.then((hashResult: any) => {
      return context.workerPool.executeTask({
        id: `validate_${session.id}`,
        type: 'validate',
        data: {
          filePath: session.filePath,
          expectedHash: hashResult.hash,
          algorithm: 'sha256'
        },
        priority: 2,
        sessionId: session.id
      });
    });
    tasks.push(validateTask);

    // Task 3: Pre-compress file for faster uploads (if compression is enabled)
    if (this.config.enableCompression) {
      const compressTask = context.workerPool.executeTask({
        id: `compress_${session.id}`,
        type: 'compress',
        data: {
          inputPath: session.filePath,
          outputPath: `${session.filePath}.compressed`,
          level: this.config.compressionLevel
        },
        priority: 3,
        sessionId: session.id
      });
      tasks.push(compressTask);
    }

    return tasks;
  }


  private async executeUploadWithBandwidthControl(
    formData: FormData, 
    session: UploadSession, 
    context: UploadContext, 
    streamIndex?: number
  ): Promise<any> {
    // Create HTTP client with bandwidth control
    const client = this.createBandwidthControlledClient(context.bandwidthManager);
    
    // Set up progress tracking
    const progressTracker = {
      loaded: 0,
      total: session.progress.total,
      startTime: Date.now()
    };

    try {
      const response = await client.post('/apps/upload', formData, {
        headers: {
          ...formData.getHeaders(),
          'Transfer-Encoding': 'chunked'
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        timeout: 0,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            progressTracker.loaded = progressEvent.loaded;
            progressTracker.total = progressEvent.total;
            
            // Emit progress update
            this.emit('progress', {
              sessionId: session.id,
              streamIndex,
              loaded: progressTracker.loaded,
              total: progressTracker.total,
              percentage: Math.round((progressTracker.loaded * 100) / progressTracker.total),
              speed: this.calculateSpeed(progressTracker),
              eta: this.calculateETA(progressTracker)
            });
          }
        }
      });

      return response.data;
    } catch (error) {
      this.emit('error', {
        sessionId: session.id,
        streamIndex,
        error
      });
      throw error;
    }
  }

  private createBandwidthControlledClient(bandwidthManager: BandwidthManager): AxiosInstance {
    const axios = require('axios');
    
    return axios.create({
      timeout: 0,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      // Add bandwidth throttling interceptor
      transformRequest: [(data: any) => {
        if (bandwidthManager.isThrottlingEnabled()) {
          return bandwidthManager.throttleStream(data);
        }
        return data;
      }]
    });
  }


  private calculateSpeed(progress: any): number {
    const elapsed = Date.now() - progress.startTime;
    return progress.loaded / (elapsed / 1000);
  }

  private calculateETA(progress: any): number {
    const speed = this.calculateSpeed(progress);
    const remaining = progress.total - progress.loaded;
    return remaining / speed;
  }

  getActiveUploads(): any[] {
    return Array.from(this.activeUploads.values());
  }

  getUploadContext(uploadId: string): any {
    return this.activeUploads.get(uploadId);
  }
}
