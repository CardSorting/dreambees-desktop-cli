import fs from 'fs-extra';
import path from 'path';
import portfinder from 'portfinder';

export class PortManager {
  private projectPath: string;
  private portFile: string;

  constructor(projectPath: string) {
    this.projectPath = projectPath;
    this.portFile = path.join(projectPath, '.dreambees-port');
  }

  async setup(): Promise<void> {
    // Create a port management utility
    const portManagerScript = `
const portfinder = require('portfinder');
const fs = require('fs');
const path = require('path');

class PortManager {
  constructor() {
    this.portFile = path.join(process.cwd(), '.dreambees-port');
  }

  async getAvailablePort(startPort = 3000) {
    try {
      const port = await portfinder.getPortPromise({ port: startPort });
      await this.savePort(port);
      return port;
    } catch (error) {
      console.error('Failed to find available port:', error);
      return startPort;
    }
  }

  async savePort(port) {
    try {
      await fs.promises.writeFile(this.portFile, port.toString());
    } catch (error) {
      console.error('Failed to save port:', error);
    }
  }

  async getSavedPort() {
    try {
      if (await fs.promises.access(this.portFile).then(() => true).catch(() => false)) {
        const port = await fs.promises.readFile(this.portFile, 'utf8');
        return parseInt(port.trim(), 10);
      }
    } catch (error) {
      console.error('Failed to read saved port:', error);
    }
    return null;
  }

  async cleanup() {
    try {
      if (await fs.promises.access(this.portFile).then(() => true).catch(() => false)) {
        await fs.promises.unlink(this.portFile);
      }
    } catch (error) {
      console.error('Failed to cleanup port file:', error);
    }
  }
}

module.exports = PortManager;
`;

    await fs.writeFile(
      path.join(this.projectPath, 'scripts', 'port-manager.js'),
      portManagerScript
    );

    // Ensure scripts directory exists
    await fs.ensureDir(path.join(this.projectPath, 'scripts'));
  }

  async getAvailablePort(startPort: number = 3000): Promise<number> {
    try {
      const port = await portfinder.getPortPromise({ port: startPort });
      await this.savePort(port);
      return port;
    } catch (error) {
      console.error('Failed to find available port:', error);
      return startPort;
    }
  }

  private async savePort(port: number): Promise<void> {
    try {
      await fs.writeFile(this.portFile, port.toString());
    } catch (error) {
      console.error('Failed to save port:', error);
    }
  }

  async getSavedPort(): Promise<number | null> {
    try {
      if (await fs.pathExists(this.portFile)) {
        const port = await fs.readFile(this.portFile, 'utf8');
        return parseInt(port.trim(), 10);
      }
    } catch (error) {
      console.error('Failed to read saved port:', error);
    }
    return null;
  }

  async cleanup(): Promise<void> {
    try {
      if (await fs.pathExists(this.portFile)) {
        await fs.unlink(this.portFile);
      }
    } catch (error) {
      console.error('Failed to cleanup port file:', error);
    }
  }
}
