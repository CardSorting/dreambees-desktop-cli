import { UploadProgress, UploadOptions } from '../api/dreambees-api';

export interface UploadResult {
  success: boolean;
  message: string;
  jobId: string;
  status: string;
  estimatedTime: string;
}

export interface UploadSession {
  id: string;
  filePath: string;
  options: UploadOptions;
  startTime: number;
  status: 'pending' | 'active' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: UploadProgress;
  workers: string[];
  retryCount: number;
  error?: string;
}

export interface UploadManagerConfig {
  maxConcurrentUploads: number;
  maxWorkersPerUpload: number; // Workers for background tasks (hashing, validation, compression)
  chunkSize: number; // Internal processing chunk size, not upload chunks
  retryAttempts: number;
  retryDelay: number;
  bandwidthLimit?: number; // bytes per second
  enableCompression: boolean;
  compressionLevel: number;
}

export interface StreamConfig {
  chunkSize: number;
  enableCompression: boolean;
  compressionLevel: number;
}

export interface StreamSession {
  id: string;
  filePath: string;
  config: StreamConfig;
  streams: Map<string, any>;
  isPaused: boolean;
  isActive: boolean;
  totalSize: number;
  processedSize: number;
  startTime: number;
}

export interface WorkerInfo {
  id: string;
  worker: any;
  isBusy: boolean;
  currentTask?: string;
  startTime?: number;
  lastActivity: number;
}

export interface WorkerTask {
  id: string;
  type: 'upload' | 'compress' | 'hash' | 'validate';
  data: any;
  priority: number;
  sessionId: string;
  resolve?: (value: any) => void;
  reject?: (error: any) => void;
}

export interface CoordinationConfig {
  maxConcurrentUploads: number;
  maxWorkersPerUpload: number;
  chunkSize: number;
  retryAttempts: number;
  retryDelay: number;
  enableCompression: boolean;
  compressionLevel: number;
}

export interface UploadContext {
  streamManager: any;
  workerPool: any;
  bandwidthManager: any;
}

export interface BandwidthConfig {
  maxBandwidth?: number; // bytes per second
  burstSize?: number; // bytes
  smoothingFactor?: number; // 0-1
}

export interface RetryConfig {
  maxAttempts: number;
  baseDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
  jitter: boolean;
}

export interface RetryAttempt {
  sessionId: string;
  attempt: number;
  nextRetryTime: number;
  error?: Error;
  config: RetryConfig;
}
