import fs from 'fs-extra';
import path from 'path';
import semver from 'semver';
import crypto from 'crypto';
import { AppManager, Release } from './app-manager';

export interface UpdateCheck {
  hasUpdate: boolean;
  latestVersion?: string;
  downloadUrl?: string;
  releaseNotes?: string;
  publishedAt?: string;
  fileSize?: number;
  checksum?: string;
}

export interface ReleaseData {
  app: string;
  version: string;
  platforms: string[];
  github_release_url?: string;
  release_notes?: string;
}

export class ReleaseManager {
  private appsDirectory: string;
  private appManager: AppManager;

  constructor(appsDirectory: string) {
    this.appsDirectory = appsDirectory;
    this.appManager = new AppManager(appsDirectory);
  }

  async checkForUpdate(
    appName: string,
    currentVersion: string,
    platform: string
  ): Promise<UpdateCheck> {
    try {
      const app = await this.appManager.getApp(appName);
      if (!app) {
        return { hasUpdate: false };
      }

      const latestRelease = await this.getLatestRelease(appName, platform);
      if (!latestRelease) {
        return { hasUpdate: false };
      }

      const hasUpdate = semver.gt(latestRelease.version, currentVersion);
      
      if (!hasUpdate) {
        return { hasUpdate: false };
      }

      return {
        hasUpdate: true,
        latestVersion: latestRelease.version,
        downloadUrl: latestRelease.downloadUrl,
        releaseNotes: latestRelease.releaseNotes,
        publishedAt: latestRelease.publishedAt,
        fileSize: latestRelease.fileSize,
        checksum: latestRelease.checksum
      };
    } catch (error) {
      console.error(`Failed to check for update for ${appName}:`, error);
      return { hasUpdate: false };
    }
  }

  async getLatestRelease(appName: string, platform?: string): Promise<Release | null> {
    try {
      const app = await this.appManager.getApp(appName);
      if (!app || app.releases.length === 0) {
        return null;
      }

      let releases = app.releases;
      
      if (platform) {
        releases = releases.filter(r => r.platform === platform);
      }

      if (releases.length === 0) {
        return null;
      }

      // Sort by version and return the latest
      releases.sort((a, b) => semver.compare(b.version, a.version));
      return releases[0];
    } catch (error) {
      console.error(`Failed to get latest release for ${appName}:`, error);
      return null;
    }
  }

  async createRelease(releaseData: ReleaseData): Promise<Release> {
    try {
      const { app: appName, version, platforms, release_notes } = releaseData;
      
      // Ensure app exists
      let app = await this.appManager.getApp(appName);
      if (!app) {
        app = await this.appManager.createApp(appName);
      }

      // Create release directory
      const appPath = path.join(this.appsDirectory, appName);
      const releasesPath = path.join(appPath, 'releases', version);
      await fs.ensureDir(releasesPath);

      // Create release metadata
      const releaseMetadata = {
        version,
        platforms,
        releaseNotes: release_notes,
        publishedAt: new Date().toISOString(),
        githubReleaseUrl: releaseData.github_release_url
      };

      await fs.writeJson(
        path.join(releasesPath, 'metadata.json'),
        releaseMetadata,
        { spaces: 2 }
      );

      // Update app metadata
      await this.appManager.updateAppMetadata(appName, {
        latestVersion: version,
        updatedAt: new Date().toISOString()
      });

      return {
        version,
        platform: platforms[0] || 'unknown',
        downloadUrl: '',
        releaseNotes: release_notes,
        publishedAt: releaseMetadata.publishedAt
      };
    } catch (error) {
      console.error('Failed to create release:', error);
      throw error;
    }
  }

  async getDownloadUrl(
    appName: string,
    version: string,
    platform: string
  ): Promise<string | null> {
    try {
      const appPath = path.join(this.appsDirectory, appName);
      const releasesPath = path.join(appPath, 'releases', version);
      
      if (!await fs.pathExists(releasesPath)) {
        return null;
      }

      const entries = await fs.readdir(releasesPath, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isFile() && this.isPlatformFile(entry.name, platform)) {
          const filePath = path.join(releasesPath, entry.name);
          return `/apps/${path.relative(this.appsDirectory, filePath)}`;
        }
      }
      
      return null;
    } catch (error) {
      console.error(`Failed to get download URL for ${appName} ${version}:`, error);
      return null;
    }
  }

  async handleGitHubRelease(githubRelease: any): Promise<void> {
    try {
      const { tag_name, name, body, assets } = githubRelease;
      
      // Extract app name from repository or release name
      const appName = this.extractAppNameFromRelease(githubRelease);
      const version = tag_name.replace(/^v/, ''); // Remove 'v' prefix if present
      
      const platforms: string[] = [];
      const releaseData: ReleaseData = {
        app: appName,
        version,
        platforms,
        github_release_url: githubRelease.html_url,
        release_notes: body
      };

      // Process assets to determine platforms
      for (const asset of assets) {
        const platform = this.getPlatformFromFilename(asset.name);
        if (platform !== 'unknown' && !platforms.includes(platform)) {
          platforms.push(platform);
        }
      }

      releaseData.platforms = platforms;

      // Create release record
      await this.createRelease(releaseData);

      console.log(`Processed GitHub release: ${appName} v${version}`);
    } catch (error) {
      console.error('Failed to handle GitHub release:', error);
    }
  }

  async calculateFileChecksum(filePath: string): Promise<string> {
    try {
      const fileBuffer = await fs.readFile(filePath);
      return crypto.createHash('sha256').update(fileBuffer).digest('hex');
    } catch (error) {
      console.error(`Failed to calculate checksum for ${filePath}:`, error);
      return '';
    }
  }

  private isPlatformFile(filename: string, platform: string): boolean {
    const ext = path.extname(filename).toLowerCase();
    
    switch (platform) {
      case 'win':
        return ext === '.exe' || filename.includes('win');
      case 'mac':
        return ext === '.dmg' || filename.includes('mac');
      case 'linux':
        return ext === '.appimage' || ext === '.deb' || ext === '.rpm' || filename.includes('linux');
      default:
        return false;
    }
  }

  private getPlatformFromFilename(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    
    if (ext === '.exe' || filename.includes('win')) return 'win';
    if (ext === '.dmg' || filename.includes('mac')) return 'mac';
    if (ext === '.appimage' || ext === '.deb' || ext === '.rpm' || filename.includes('linux')) return 'linux';
    
    return 'unknown';
  }

  private extractAppNameFromRelease(githubRelease: any): string {
    // Try to extract from repository name
    if (githubRelease.repository && githubRelease.repository.name) {
      return githubRelease.repository.name;
    }
    
    // Try to extract from release name
    if (githubRelease.name) {
      return githubRelease.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    }
    
    // Fallback to a default name
    return 'unknown-app';
  }
}
