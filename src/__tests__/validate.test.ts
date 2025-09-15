import { validateNextJsProject } from '../utils/validate';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';

describe('validateNextJsProject', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dreambees-test-'));
  });

  afterEach(async () => {
    await fs.remove(tempDir);
  });

  it('should validate a valid Next.js project', async () => {
    // Create a valid package.json
    const packageJson = {
      name: 'test-app',
      dependencies: {
        next: '^14.0.0'
      }
    };
    await fs.writeJson(path.join(tempDir, 'package.json'), packageJson);

    const result = await validateNextJsProject(tempDir);

    expect(result.isValid).toBe(true);
    expect(result.packageName).toBe('test-app');
    expect(result.port).toBe(3000);
  });

  it('should reject non-existent directory', async () => {
    const result = await validateNextJsProject('/non/existent/path');

    expect(result.isValid).toBe(false);
    expect(result.error).toContain('does not exist');
  });

  it('should reject project without package.json', async () => {
    const result = await validateNextJsProject(tempDir);

    expect(result.isValid).toBe(false);
    expect(result.error).toContain('No package.json found');
  });

  it('should reject project without Next.js dependency', async () => {
    const packageJson = {
      name: 'test-app',
      dependencies: {
        react: '^18.0.0'
      }
    };
    await fs.writeJson(path.join(tempDir, 'package.json'), packageJson);

    const result = await validateNextJsProject(tempDir);

    expect(result.isValid).toBe(false);
    expect(result.error).toContain('Next.js dependency not found');
  });

  it('should extract port from dev script', async () => {
    const packageJson = {
      name: 'test-app',
      dependencies: {
        next: '^14.0.0'
      },
      scripts: {
        dev: 'next dev --port 4000'
      }
    };
    await fs.writeJson(path.join(tempDir, 'package.json'), packageJson);

    const result = await validateNextJsProject(tempDir);

    expect(result.isValid).toBe(true);
    expect(result.port).toBe(4000);
  });
});
