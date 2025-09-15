import fs from 'fs-extra';
import path from 'path';
import semver from 'semver';

export interface App {
  name: string;
  description?: string;
  latestVersion: string;
  platforms: string[];
  releases: Release[];
  createdAt: string;
  updatedAt: string;
}

export interface Release {
  version: string;
  platform: string;
  downloadUrl: string;
  releaseNotes?: string;
  publishedAt: string;
  fileSize?: number;
  checksum?: string;
}

export class AppManager {
  private appsDirectory: string;

  constructor(appsDirectory: string) {
    this.appsDirectory = appsDirectory;
  }

  async getAllApps(): Promise<App[]> {
    try {
      const apps: App[] = [];
      const entries = await fs.readdir(this.appsDirectory, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const appPath = path.join(this.appsDirectory, entry.name);
          const app = await this.getApp(entry.name);
          if (app) {
            apps.push(app);
          }
        }
      }
      
      return apps;
    } catch (error) {
      console.error('Failed to get all apps:', error);
      return [];
    }
  }

  async getApp(appName: string): Promise<App | null> {
    try {
      const appPath = path.join(this.appsDirectory, appName);
      
      if (!await fs.pathExists(appPath)) {
        return null;
      }

      const metadataPath = path.join(appPath, 'metadata.json');
      let metadata: any = {};
      
      if (await fs.pathExists(metadataPath)) {
        metadata = await fs.readJson(metadataPath);
      }

      const releases = await this.getAppReleases(appName);
      const latestVersion = this.getLatestVersion(releases);

      return {
        name: appName,
        description: metadata.description,
        latestVersion,
        platforms: this.getUniquePlatforms(releases),
        releases,
        createdAt: metadata.createdAt || new Date().toISOString(),
        updatedAt: metadata.updatedAt || new Date().toISOString()
      };
    } catch (error) {
      console.error(`Failed to get app ${appName}:`, error);
      return null;
    }
  }

  async createApp(appName: string, description?: string): Promise<App> {
    const appPath = path.join(this.appsDirectory, appName);
    await fs.ensureDir(appPath);

    const metadata = {
      description,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await fs.writeJson(path.join(appPath, 'metadata.json'), metadata, { spaces: 2 });

    return {
      name: appName,
      description,
      latestVersion: '0.0.0',
      platforms: [],
      releases: [],
      createdAt: metadata.createdAt,
      updatedAt: metadata.updatedAt
    };
  }

  async updateAppMetadata(appName: string, updates: Partial<App>): Promise<void> {
    const appPath = path.join(this.appsDirectory, appName);
    const metadataPath = path.join(appPath, 'metadata.json');
    
    let metadata: any = {};
    if (await fs.pathExists(metadataPath)) {
      metadata = await fs.readJson(metadataPath);
    }

    metadata = {
      ...metadata,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    await fs.writeJson(metadataPath, metadata, { spaces: 2 });
  }

  private async getAppReleases(appName: string): Promise<Release[]> {
    try {
      const appPath = path.join(this.appsDirectory, appName);
      const releasesPath = path.join(appPath, 'releases');
      
      if (!await fs.pathExists(releasesPath)) {
        return [];
      }

      const releases: Release[] = [];
      const entries = await fs.readdir(releasesPath, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const versionPath = path.join(releasesPath, entry.name);
          const versionReleases = await this.getVersionReleases(versionPath, entry.name);
          releases.push(...versionReleases);
        }
      }
      
      return releases.sort((a, b) => semver.compare(b.version, a.version));
    } catch (error) {
      console.error(`Failed to get releases for ${appName}:`, error);
      return [];
    }
  }

  private async getVersionReleases(versionPath: string, version: string): Promise<Release[]> {
    try {
      const releases: Release[] = [];
      const entries = await fs.readdir(versionPath, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isFile()) {
          const filePath = path.join(versionPath, entry.name);
          const stats = await fs.stat(filePath);
          const platform = this.getPlatformFromFilename(entry.name);
          
          releases.push({
            version,
            platform,
            downloadUrl: `/apps/${path.basename(this.appsDirectory)}/${path.relative(this.appsDirectory, filePath)}`,
            publishedAt: stats.birthtime.toISOString(),
            fileSize: stats.size
          });
        }
      }
      
      return releases;
    } catch (error) {
      console.error(`Failed to get version releases for ${version}:`, error);
      return [];
    }
  }

  private getPlatformFromFilename(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    
    if (ext === '.exe' || filename.includes('win')) return 'win';
    if (ext === '.dmg' || filename.includes('mac')) return 'mac';
    if (ext === '.appimage' || ext === '.deb' || ext === '.rpm' || filename.includes('linux')) return 'linux';
    
    return 'unknown';
  }

  private getLatestVersion(releases: Release[]): string {
    if (releases.length === 0) return '0.0.0';
    
    const versions = releases.map(r => r.version).filter(v => semver.valid(v));
    if (versions.length === 0) return '0.0.0';
    
    return semver.maxSatisfying(versions, '*') || '0.0.0';
  }

  private getUniquePlatforms(releases: Release[]): string[] {
    const platforms = new Set(releases.map(r => r.platform));
    return Array.from(platforms).filter(p => p !== 'unknown');
  }
}
