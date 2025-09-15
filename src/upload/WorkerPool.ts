import { EventEmitter } from 'events';
import { Worker } from 'worker_threads';
import * as path from 'path';
import * as os from 'os';
import { WorkerInfo, WorkerTask } from './types';

export class WorkerPool extends EventEmitter {
  private workers: Map<string, WorkerInfo> = new Map();
  private availableWorkers: Set<string> = new Set();
  private taskQueue: WorkerTask[] = [];
  private maxWorkers: number;
  private workerScript: string;

  constructor(maxWorkers: number = os.cpus().length) {
    super();
    this.maxWorkers = maxWorkers;
    this.workerScript = path.join(__dirname, 'workers', 'upload-worker.js');
    
    this.initializeWorkers();
  }

  private async initializeWorkers(): Promise<void> {
    for (let i = 0; i < this.maxWorkers; i++) {
      await this.createWorker();
    }
  }

  private async createWorker(): Promise<string> {
    const workerId = `worker_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    try {
      const worker = new Worker(this.workerScript, {
        workerData: { workerId }
      });

      const workerInfo: WorkerInfo = {
        id: workerId,
        worker,
        isBusy: false,
        lastActivity: Date.now()
      };

      // Set up worker event handlers
      worker.on('message', (result) => {
        this.handleWorkerMessage(workerId, result);
      });

      worker.on('error', (error) => {
        this.handleWorkerError(workerId, error);
      });

      worker.on('exit', (code) => {
        this.handleWorkerExit(workerId, code);
      });

      this.workers.set(workerId, workerInfo);
      this.availableWorkers.add(workerId);

      this.emit('workerCreated', workerId);
      return workerId;
    } catch (error) {
      this.emit('workerError', workerId, error);
      throw error;
    }
  }

  private handleWorkerMessage(workerId: string, result: any): void {
    const workerInfo = this.workers.get(workerId);
    if (!workerInfo) return;

    workerInfo.isBusy = false;
    workerInfo.currentTask = undefined;
    workerInfo.lastActivity = Date.now();
    
    this.availableWorkers.add(workerId);
    this.emit('workerComplete', workerId, result);

    // Process next task in queue
    this.processNextTask();
  }

  private handleWorkerError(workerId: string, error: Error): void {
    const workerInfo = this.workers.get(workerId);
    if (workerInfo) {
      workerInfo.isBusy = false;
      workerInfo.currentTask = undefined;
      this.availableWorkers.add(workerId);
    }

    this.emit('workerError', workerId, error);
    this.processNextTask();
  }

  private handleWorkerExit(workerId: string, code: number): void {
    const workerInfo = this.workers.get(workerId);
    if (workerInfo) {
      this.workers.delete(workerId);
      this.availableWorkers.delete(workerId);
      
      // Recreate worker if it exited unexpectedly
      if (code !== 0) {
        this.createWorker().catch(error => {
          this.emit('workerError', workerId, error);
        });
      }
    }

    this.emit('workerExit', workerId, code);
  }

  async allocateWorkers(count: number): Promise<WorkerInfo[]> {
    const allocated: WorkerInfo[] = [];
    const needed = Math.min(count, this.availableWorkers.size);

    for (let i = 0; i < needed; i++) {
      const workerId = this.availableWorkers.values().next().value;
      if (workerId) {
        const workerInfo = this.workers.get(workerId);
        if (workerInfo) {
          workerInfo.isBusy = true;
          this.availableWorkers.delete(workerId);
          allocated.push(workerInfo);
        }
      }
    }

    return allocated;
  }

  async releaseWorkers(workerIds: string[]): Promise<void> {
    for (const workerId of workerIds) {
      const workerInfo = this.workers.get(workerId);
      if (workerInfo) {
        workerInfo.isBusy = false;
        workerInfo.currentTask = undefined;
        this.availableWorkers.add(workerId);
      }
    }
  }

  async executeTask(task: WorkerTask): Promise<any> {
    return new Promise((resolve, reject) => {
      const enhancedTask = {
        ...task,
        resolve,
        reject
      };

      this.taskQueue.push(enhancedTask);
      this.taskQueue.sort((a, b) => b.priority - a.priority); // Higher priority first
      
      this.processNextTask();
    });
  }

  private processNextTask(): void {
    if (this.taskQueue.length === 0 || this.availableWorkers.size === 0) {
      return;
    }

    const task = this.taskQueue.shift();
    if (!task) return;

    const workerId = this.availableWorkers.values().next().value;
    if (!workerId) {
      this.taskQueue.unshift(task);
      return;
    }

    const workerInfo = this.workers.get(workerId);
    if (!workerInfo) {
      this.taskQueue.unshift(task);
      return;
    }

    workerInfo.isBusy = true;
    workerInfo.currentTask = task.id;
    workerInfo.startTime = Date.now();
    this.availableWorkers.delete(workerId);

    // Send task to worker
    workerInfo.worker.postMessage({
      type: 'execute',
      task: {
        id: task.id,
        type: task.type,
        data: task.data,
        sessionId: task.sessionId
      }
    });

    // Set up task completion handler
    const handleTaskComplete = (result: any) => {
      if (result.taskId === task.id) {
        workerInfo.worker.off('message', handleTaskComplete);
        task.resolve?.(result.data);
      }
    };

    const handleTaskError = (error: any) => {
      if (error.taskId === task.id) {
        workerInfo.worker.off('error', handleTaskError);
        task.reject?.(error);
      }
    };

    workerInfo.worker.on('message', handleTaskComplete);
    workerInfo.worker.on('error', handleTaskError);
  }

  getWorkerStats(): {
    total: number;
    available: number;
    busy: number;
    queueLength: number;
  } {
    return {
      total: this.workers.size,
      available: this.availableWorkers.size,
      busy: this.workers.size - this.availableWorkers.size,
      queueLength: this.taskQueue.length
    };
  }

  getWorkerInfo(workerId: string): WorkerInfo | undefined {
    return this.workers.get(workerId);
  }

  getAllWorkers(): WorkerInfo[] {
    return Array.from(this.workers.values());
  }

  async shutdown(): Promise<void> {
    // Cancel all pending tasks
    this.taskQueue.forEach(task => {
      task.reject?.(new Error('Worker pool shutting down'));
    });
    this.taskQueue = [];

    // Terminate all workers
    const terminationPromises = Array.from(this.workers.values()).map(workerInfo => {
      return new Promise<void>((resolve) => {
        workerInfo.worker.terminate().then(() => {
          resolve();
        }).catch(() => {
          resolve(); // Ignore termination errors
        });
      });
    });

    await Promise.all(terminationPromises);
    this.workers.clear();
    this.availableWorkers.clear();
  }
}
