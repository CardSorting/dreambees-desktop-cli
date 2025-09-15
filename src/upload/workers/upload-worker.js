const { parentPort, workerData } = require('worker_threads');
const crypto = require('crypto');
const { createGzip, createGunzip } = require('zlib');
const { pipeline } = require('stream');
const { promisify } = require('util');
const fs = require('fs-extra');
const path = require('path');

const pipelineAsync = promisify(pipeline);

class UploadWorker {
  constructor(workerId) {
    this.workerId = workerId;
    this.isBusy = false;
    this.currentTask = null;
    
    this.setupMessageHandler();
  }

  setupMessageHandler() {
    parentPort.on('message', async (message) => {
      try {
        if (message.type === 'execute') {
          await this.executeTask(message.task);
        } else if (message.type === 'shutdown') {
          await this.shutdown();
        }
      } catch (error) {
        this.sendError(message.task?.id, error);
      }
    });
  }

  async executeTask(task) {
    this.isBusy = true;
    this.currentTask = task;

    try {
      let result;
      
      switch (task.type) {
        case 'upload':
          result = await this.handleUploadTask(task);
          break;
        case 'compress':
          result = await this.handleCompressTask(task);
          break;
        case 'hash':
          result = await this.handleHashTask(task);
          break;
        case 'validate':
          result = await this.handleValidateTask(task);
          break;
        default:
          throw new Error(`Unknown task type: ${task.type}`);
      }

      this.sendResult(task.id, result);
    } catch (error) {
      this.sendError(task.id, error);
    } finally {
      this.isBusy = false;
      this.currentTask = null;
    }
  }

  async handleUploadTask(task) {
    const { filePath, options } = task.data;
    
    // Validate file exists
    if (!await fs.pathExists(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    // Get file stats
    const stats = await fs.stat(filePath);
    
    return {
      success: true,
      filePath,
      fileSize: stats.size,
      checksum: await this.calculateFileHash(filePath),
      timestamp: Date.now()
    };
  }

  async handleCompressTask(task) {
    const { inputPath, outputPath, level = 6 } = task.data;
    
    // Create compression pipeline
    const readStream = fs.createReadStream(inputPath);
    const writeStream = fs.createWriteStream(outputPath);
    const gzipStream = createGzip({ level });

    await pipelineAsync(readStream, gzipStream, writeStream);

    // Get compressed file stats
    const stats = await fs.stat(outputPath);
    
    return {
      success: true,
      inputPath,
      outputPath,
      originalSize: (await fs.stat(inputPath)).size,
      compressedSize: stats.size,
      compressionRatio: stats.size / (await fs.stat(inputPath)).size,
      timestamp: Date.now()
    };
  }

  async handleHashTask(task) {
    const { filePath, algorithm = 'sha256' } = task.data;
    
    const hash = await this.calculateFileHash(filePath, algorithm);
    
    return {
      success: true,
      filePath,
      algorithm,
      hash,
      timestamp: Date.now()
    };
  }

  async handleValidateTask(task) {
    const { filePath, expectedHash, algorithm = 'sha256' } = task.data;
    
    const actualHash = await this.calculateFileHash(filePath, algorithm);
    const isValid = actualHash === expectedHash;
    
    return {
      success: true,
      filePath,
      algorithm,
      expectedHash,
      actualHash,
      isValid,
      timestamp: Date.now()
    };
  }

  async calculateFileHash(filePath, algorithm = 'sha256') {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash(algorithm);
      const stream = fs.createReadStream(filePath);
      
      stream.on('data', (data) => {
        hash.update(data);
      });
      
      stream.on('end', () => {
        resolve(hash.digest('hex'));
      });
      
      stream.on('error', reject);
    });
  }

  sendResult(taskId, result) {
    parentPort.postMessage({
      type: 'result',
      taskId,
      data: result,
      workerId: this.workerId,
      timestamp: Date.now()
    });
  }

  sendError(taskId, error) {
    parentPort.postMessage({
      type: 'error',
      taskId,
      error: {
        message: error.message,
        stack: error.stack,
        name: error.name
      },
      workerId: this.workerId,
      timestamp: Date.now()
    });
  }

  async shutdown() {
    this.isBusy = false;
    this.currentTask = null;
    
    parentPort.postMessage({
      type: 'shutdown',
      workerId: this.workerId,
      timestamp: Date.now()
    });
  }
}

// Initialize worker
const worker = new UploadWorker(workerData.workerId);

// Handle process termination
process.on('SIGTERM', async () => {
  await worker.shutdown();
  process.exit(0);
});

process.on('SIGINT', async () => {
  await worker.shutdown();
  process.exit(0);
});
