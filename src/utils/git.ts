import fs from 'fs-extra';
import path from 'path';
import execa from 'execa';

export async function setupGitIntegration(projectPath: string): Promise<void> {
  try {
    // Check if git is initialized
    const gitDir = path.join(projectPath, '.git');
    if (!await fs.pathExists(gitDir)) {
      console.log('Initializing git repository...');
      await execa('git', ['init'], { cwd: projectPath });
    }

    // Create .gitignore entries for electron files
    const gitignorePath = path.join(projectPath, '.gitignore');
    let gitignoreContent = '';

    if (await fs.pathExists(gitignorePath)) {
      gitignoreContent = await fs.readFile(gitignorePath, 'utf8');
    }

    const electronIgnores = [
      '',
      '# DreamBees-Desk',
      'electron/node_modules/',
      'electron/dist-electron/',
      '.dreambees-port',
      'scripts/port-manager.js'
    ];

    const newIgnores = electronIgnores.filter(ignore => 
      !gitignoreContent.includes(ignore.replace('# ', ''))
    );

    if (newIgnores.length > 0) {
      await fs.writeFile(
        gitignorePath,
        gitignoreContent + newIgnores.join('\n')
      );
    }

    // Create initial commit if no commits exist
    try {
      await execa('git', ['rev-parse', '--verify', 'HEAD'], { cwd: projectPath });
    } catch {
      // No commits exist, create initial commit
      await execa('git', ['add', '.'], { cwd: projectPath });
      await execa('git', ['commit', '-m', 'Initial commit with DreamBees-Desk integration'], { cwd: projectPath });
    }

  } catch (error) {
    console.warn('Git integration setup failed:', error);
    // Don't throw error as git setup is optional
  }
}
