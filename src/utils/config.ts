import fs from 'fs-extra';
import path from 'path';
import os from 'os';

export interface Config {
  apiKey?: string;
  defaultAppName?: string;
  defaultPlatform?: string;
  lastLogin?: string;
  apiUrl?: string;
}

const CONFIG_DIR = path.join(os.homedir(), '.dreambees');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export async function getConfig(): Promise<Config> {
  try {
    let configData: Config = {};
    
    if (await fs.pathExists(CONFIG_FILE)) {
      configData = await fs.readJson(CONFIG_FILE);
    }
    
    // Override with environment variables if present
    if (process.env.DREAMBEES_API_KEY) {
      configData.apiKey = process.env.DREAMBEES_API_KEY;
    }
    if (process.env.DREAMBEES_API_URL) {
      configData.apiUrl = process.env.DREAMBEES_API_URL;
    }
    
    return configData;
  } catch (error) {
    console.warn('Failed to read config file:', error);
  }
  
  return {};
}

export async function saveConfig(config: Partial<Config>): Promise<void> {
  try {
    await fs.ensureDir(CONFIG_DIR);
    
    const existingConfig = await getConfig();
    const newConfig = { ...existingConfig, ...config };
    
    await fs.writeJson(CONFIG_FILE, newConfig, { spaces: 2 });
  } catch (error) {
    throw new Error(`Failed to save config: ${error instanceof Error ? error.message : error}`);
  }
}

export async function clearConfig(): Promise<void> {
  try {
    if (await fs.pathExists(CONFIG_FILE)) {
      await fs.remove(CONFIG_FILE);
    }
  } catch (error) {
    throw new Error(`Failed to clear config: ${error instanceof Error ? error.message : error}`);
  }
}

export function getConfigPath(): string {
  return CONFIG_FILE;
}
