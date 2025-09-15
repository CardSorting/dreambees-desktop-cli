import fs from 'fs-extra';
import path from 'path';

export interface ProjectInfo {
  isValid: boolean;
  error?: string;
  packageName?: string;
  port?: number;
  hasNextConfig?: boolean;
}

export async function validateNextJsProject(projectPath: string): Promise<ProjectInfo> {
  try {
    // Check if directory exists
    if (!await fs.pathExists(projectPath)) {
      return {
        isValid: false,
        error: 'Project directory does not exist'
      };
    }

    // Check for package.json
    const packageJsonPath = path.join(projectPath, 'package.json');
    if (!await fs.pathExists(packageJsonPath)) {
      return {
        isValid: false,
        error: 'No package.json found. This doesn\'t appear to be a Node.js project.'
      };
    }

    const packageJson = await fs.readJson(packageJsonPath);
    
    // Check for Next.js dependency
    const dependencies = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies
    };

    const hasNext = dependencies.next || dependencies['@next/next'];
    if (!hasNext) {
      return {
        isValid: false,
        error: 'Next.js dependency not found. Please ensure Next.js is installed.'
      };
    }

    // Check for next.config.js or next.config.mjs
    const nextConfigPath = path.join(projectPath, 'next.config.js');
    const nextConfigMjsPath = path.join(projectPath, 'next.config.mjs');
    const hasNextConfig = await fs.pathExists(nextConfigPath) || await fs.pathExists(nextConfigMjsPath);

    // Extract port from package.json scripts or default to 3000
    let port = 3000;
    if (packageJson.scripts?.dev) {
      const portMatch = packageJson.scripts.dev.match(/--port\s+(\d+)/);
      if (portMatch) {
        port = parseInt(portMatch[1], 10);
      }
    }

    return {
      isValid: true,
      packageName: packageJson.name,
      port,
      hasNextConfig
    };

  } catch (error) {
    return {
      isValid: false,
      error: `Failed to validate project: ${error instanceof Error ? error.message : error}`
    };
  }
}
