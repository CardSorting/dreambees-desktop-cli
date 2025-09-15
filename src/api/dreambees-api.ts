import axios, { AxiosInstance } from 'axios';
import fs from 'fs-extra';
import FormData from 'form-data';
import path from 'path';
import { createReadStream } from 'fs';
import { createGzip } from 'zlib';
import { Transform } from 'stream';
import { EventEmitter } from 'events';
import { UploadManager, UploadManagerConfig } from '../upload';

export interface Account {
  id: string;
  email: string;
  plan: 'FREE' | 'PRO';
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  appsCount: number;
  maxApps: number;
  createdAt: string;
}

export interface App {
  id: string;
  name: string;
  description?: string;
  latestVersion: string;
  platforms: string[];
  totalVersions: number;
  totalDownloads: number;
  createdAt: string;
  updatedAt: string;
}

export interface UploadResult {
  success: boolean;
  message: string;
  jobId: string;
  status: string;
  estimatedTime: string;
}

export interface UploadOptions {
  appName: string;
  version: string;
  platform: string;
  filePath: string;
  releaseNotes?: string;
  chunkSize?: number;
  enableCompression?: boolean;
  onProgress?: (progress: UploadProgress) => void;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
  chunkIndex?: number;
  totalChunks?: number;
  speed?: number;
  eta?: number;
}

export interface ChunkUploadResult {
  chunkIndex: number;
  success: boolean;
  error?: string;
}

export class DreamBeesAPI extends EventEmitter {
  private client: AxiosInstance;
  private apiKey: string;
  private baseURL: string;
  private uploadManager: UploadManager;

  constructor(apiKey: string, baseURL?: string) {
    super();
    this.apiKey = apiKey;
    this.baseURL = baseURL || process.env.DREAMBEES_API_URL || 'http://localhost:3000/api';
    this.client = axios.create({
      baseURL: this.baseURL,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'User-Agent': 'dreambees-desktop-cli/1.0.0'
      },
      timeout: 30000
    });

    // Initialize upload manager with streaming-optimized configuration
    const uploadConfig: UploadManagerConfig = {
      maxConcurrentUploads: 2,
      maxWorkersPerUpload: 4, // Workers handle background tasks, not upload chunks
      chunkSize: 5 * 1024 * 1024, // 5MB for internal processing only
      retryAttempts: 3,
      retryDelay: 2000,
      enableCompression: true,
      compressionLevel: 6,
      bandwidthLimit: undefined // No bandwidth limit by default
    };

    this.uploadManager = new UploadManager(uploadConfig);
    this.setupUploadManagerEvents();
    this.setupErrorHandling();
  }

  private setupUploadManagerEvents(): void {
    this.uploadManager.on('progress', (sessionId: string, progress: UploadProgress) => {
      // Forward progress events to any listeners
      this.emit('progress', sessionId, progress);
    });

    this.uploadManager.on('sessionCompleted', (session: any, result: UploadResult) => {
      this.emit('uploadComplete', session, result);
    });

    this.uploadManager.on('sessionFailed', (session: any, error: Error) => {
      this.emit('uploadFailed', session, error);
    });
  }

  // Add response interceptor for error handling
  private setupErrorHandling(): void {
    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response) {
          const { status, data } = error.response;
          if (status === 401) {
            throw new Error('Unauthorized: Invalid API key');
          } else if (status === 402) {
            throw new Error('Payment required: Please upgrade your subscription');
          } else if (status === 429) {
            throw new Error('Rate limit exceeded: Please try again later');
          } else if (data?.message) {
            throw new Error(data.message);
          }
        } else if (error.code === 'ECONNREFUSED') {
          throw new Error('Connection failed: Unable to reach DreamBees servers');
        } else if (error.code === 'ENOTFOUND') {
          throw new Error('Network error: Unable to resolve DreamBees servers');
        }
        throw error;
      }
    );
  }

  async getAccount(): Promise<Account> {
    const response = await this.client.get('/auth/account');
    return response.data;
  }

  async getApps(): Promise<App[]> {
    const response = await this.client.get('/apps');
    return response.data;
  }

  async getApp(appName: string): Promise<App> {
    const response = await this.client.get(`/apps/${appName}`);
    return response.data;
  }

  async uploadApp(options: UploadOptions): Promise<UploadResult> {
    const { 
      appName, 
      version, 
      platform, 
      filePath, 
      releaseNotes,
      enableCompression = true,
      onProgress
    } = options;

    // Validate file exists
    if (!await fs.pathExists(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    // Get file stats
    const stats = await fs.stat(filePath);
    const fileSize = stats.size;

    // Check file size limit (100MB for free, 1GB for pro)
    const maxSize = 100 * 1024 * 1024; // 100MB default
    if (fileSize > maxSize) {
      throw new Error(`File too large: ${(fileSize / 1024 / 1024).toFixed(2)}MB (max: ${maxSize / 1024 / 1024}MB)`);
    }

    // Set up progress callback if provided
    if (onProgress) {
      this.uploadManager.on('progress', (sessionId: string, progress: UploadProgress) => {
        onProgress(progress);
      });
    }

    // Use the advanced upload manager
    return this.uploadManager.uploadFile({
      appName,
      version,
      platform,
      filePath,
      releaseNotes,
      enableCompression,
      onProgress
    });
  }

  // Advanced upload management methods
  getUploadManager(): UploadManager {
    return this.uploadManager;
  }

  async pauseUpload(sessionId: string): Promise<void> {
    return this.uploadManager.pauseSession(sessionId);
  }

  async resumeUpload(sessionId: string): Promise<void> {
    return this.uploadManager.resumeSession(sessionId);
  }

  async cancelUpload(sessionId: string): Promise<void> {
    return this.uploadManager.cancelSession(sessionId);
  }

  getUploadSessions() {
    return this.uploadManager.getSessions();
  }

  getUploadSession(sessionId: string) {
    return this.uploadManager.getSession(sessionId);
  }

  async shutdown(): Promise<void> {
    await this.uploadManager.shutdown();
  }


  async deleteApp(appName: string): Promise<void> {
    await this.client.delete(`/apps/${appName}`);
  }

  async getAppVersions(appName: string): Promise<any[]> {
    const response = await this.client.get(`/apps/${appName}/versions`);
    return response.data;
  }

  async deleteVersion(appName: string, version: string): Promise<void> {
    await this.client.delete(`/apps/${appName}/versions/${version}`);
  }

  async getJobStatus(jobId: string): Promise<any> {
    const response = await this.client.get(`/jobs/${jobId}`);
    return response.data;
  }

  async getLatestVersion(appName: string, platform: string): Promise<any> {
    const response = await this.client.get(`/check-update/${appName}/latest?platform=${platform}`);
    return response.data;
  }

  private getContentType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const contentTypes: { [key: string]: string } = {
      '.exe': 'application/x-msdownload',
      '.dmg': 'application/x-apple-diskimage',
      '.deb': 'application/vnd.debian.binary-package',
      '.appimage': 'application/x-executable',
      '.zip': 'application/zip',
      '.tar': 'application/x-tar',
      '.gz': 'application/gzip'
    };
    return contentTypes[ext] || 'application/octet-stream';
  }
}
