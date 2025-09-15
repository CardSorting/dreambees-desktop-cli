import { EventEmitter } from 'events';
import { createReadStream, createWriteStream } from 'fs';
import { createGzip, createGunzip } from 'zlib';
import { Transform, PassThrough, pipeline } from 'stream';
import { promisify } from 'util';
import * as fs from 'fs-extra';
import * as path from 'path';
import { StreamConfig, StreamSession } from './types';

const pipelineAsync = promisify(pipeline);

export class StreamManager extends EventEmitter {
  private sessions: Map<string, StreamSession> = new Map();
  private globalConfig: StreamConfig;

  constructor(config: StreamConfig) {
    super();
    this.globalConfig = config;
  }

  async initializeSession(sessionId: string, filePath: string, config: StreamConfig): Promise<void> {
    const stats = await fs.stat(filePath);
    
    const session: StreamSession = {
      id: sessionId,
      filePath,
      config,
      streams: new Map(),
      isPaused: false,
      isActive: false,
      totalSize: stats.size,
      processedSize: 0,
      startTime: Date.now()
    };

    this.sessions.set(sessionId, session);
    this.emit('sessionInitialized', sessionId, session);
  }

  createFileStream(sessionId: string, startByte: number = 0, endByte?: number): Transform {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    const streamId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Create file read stream with range
    const fileStream = createReadStream(session.filePath, {
      start: startByte,
      end: endByte
    });

    // Create progress tracking transform
    const progressStream = new Transform({
      transform(chunk, encoding, callback) {
        session.processedSize += chunk.length;
        
        // Emit progress update
        this.emit('progress', {
          loaded: session.processedSize,
          total: session.totalSize,
          percentage: Math.round((session.processedSize * 100) / session.totalSize),
          streamId,
          sessionId
        });
        
        callback(null, chunk);
      }
    });

    // Create compression stream if enabled
    let compressionStream: Transform | null = null;
    if (session.config.enableCompression) {
      compressionStream = createGzip({ 
        level: session.config.compressionLevel,
        chunkSize: session.config.bufferSize
      });
    }

    // Create final transform stream
    const finalStream = new PassThrough();
    
    // Set up pipeline
    let pipelineStreams: NodeJS.ReadableStream[] = [fileStream, progressStream];
    if (compressionStream) {
      pipelineStreams.push(compressionStream);
    }
    pipelineStreams.push(finalStream);

    // Handle pipeline errors
    pipelineStreams.forEach(stream => {
      stream.on('error', (error) => {
        this.emit('error', sessionId, error);
      });
    });

    // Store stream reference
    session.streams.set(streamId, finalStream);
    session.isActive = true;

    // Start the pipeline
    pipelineAsync(
      fileStream,
      progressStream,
      compressionStream || finalStream,
      finalStream
    ).catch(error => {
      this.emit('error', sessionId, error);
    });

    return finalStream;
  }


  async pauseSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.isPaused = true;
    
    // Pause all streams
    for (const stream of Array.from(session.streams.values())) {
      if (stream.pause) {
        stream.pause();
      }
    }

    this.emit('sessionPaused', sessionId);
  }

  async resumeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.isPaused = false;
    
    // Resume all streams
    for (const stream of Array.from(session.streams.values())) {
      if (stream.resume) {
        stream.resume();
      }
    }

    this.emit('sessionResumed', sessionId);
  }

  async cleanupSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    // Destroy all streams
    for (const stream of Array.from(session.streams.values())) {
      if (stream.destroy) {
        stream.destroy();
      }
    }

    session.streams.clear();
    session.isActive = false;
    this.sessions.delete(sessionId);
    
    this.emit('sessionCleaned', sessionId);
  }

  getSession(sessionId: string): StreamSession | undefined {
    return this.sessions.get(sessionId);
  }

  getAllSessions(): StreamSession[] {
    return Array.from(this.sessions.values());
  }

  getSessionStats(sessionId: string): {
    totalSize: number;
    processedSize: number;
    percentage: number;
    speed: number;
    eta: number;
  } | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const elapsed = Date.now() - session.startTime;
    const speed = session.processedSize / (elapsed / 1000);
    const remaining = session.totalSize - session.processedSize;
    const eta = remaining / speed;

    return {
      totalSize: session.totalSize,
      processedSize: session.processedSize,
      percentage: Math.round((session.processedSize * 100) / session.totalSize),
      speed,
      eta
    };
  }

  async shutdown(): Promise<void> {
    // Cleanup all sessions
    const sessionIds = Array.from(this.sessions.keys());
    await Promise.all(sessionIds.map(id => this.cleanupSession(id)));
  }
}
