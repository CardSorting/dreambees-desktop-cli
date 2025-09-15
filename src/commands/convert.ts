import chalk from 'chalk';
import ora from 'ora';
import fs from 'fs-extra';
import path from 'path';
import execa from 'execa';
import inquirer from 'inquirer';
import { validateNextJsProject } from '../utils/validate';
import { generateElectronFiles } from '../generators/electron';
import { generateGitHubAction } from '../generators/github-action';
import { setupGitIntegration } from '../utils/git';
import { PortManager } from '../utils/port-manager';

export interface ConvertOptions {
  path: string;
  name?: string;
  version?: string;
  git?: boolean;
  githubAction?: boolean;
}

export async function convertCommand(options: ConvertOptions): Promise<void> {
  const spinner = ora('Initializing DreamBees-Desk conversion...').start();

  try {
    // Validate Next.js project
    spinner.text = 'Validating Next.js project...';
    const projectPath = path.resolve(options.path);
    const projectInfo = await validateNextJsProject(projectPath);
    
    if (!projectInfo.isValid) {
      throw new Error(`Invalid Next.js project: ${projectInfo.error}`);
    }

    // Get app name if not provided
    let appName = options.name;
    if (!appName) {
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'appName',
          message: 'What should your desktop app be called?',
          default: projectInfo.packageName || 'my-desktop-app',
          validate: (input: string) => {
            if (!input.trim()) {
              return 'App name is required';
            }
            if (!/^[a-zA-Z0-9-_]+$/.test(input)) {
              return 'App name can only contain letters, numbers, hyphens, and underscores';
            }
            return true;
          }
        }
      ]);
      appName = answers.appName;
    }

    // Generate Electron files
    spinner.text = 'Generating Electron wrapper...';
    await generateElectronFiles(projectPath, {
      appName: appName!,
      version: options.version || '1.0.0',
      nextJsPort: projectInfo.port || 3000
    });

    // Setup port management
    spinner.text = 'Setting up port management...';
    const portManager = new PortManager(projectPath);
    await portManager.setup();

    // Generate GitHub Action if requested
    if (options.githubAction !== false) {
      spinner.text = 'Generating GitHub Action...';
      await generateGitHubAction(projectPath, appName!);
    }

    // Setup git integration if requested
    if (options.git !== false) {
      spinner.text = 'Setting up git integration...';
      await setupGitIntegration(projectPath);
    }

    spinner.succeed(chalk.green('Successfully converted Next.js app to desktop app!'));

    console.log(chalk.blue('\n📦 What was created:'));
    console.log(chalk.gray('  • Electron wrapper with auto-updater'));
    console.log(chalk.gray('  • Port management and process cleanup'));
    console.log(chalk.gray('  • GitHub Action for automated builds'));
    console.log(chalk.gray('  • Update server configuration'));

    console.log(chalk.blue('\n🚀 Next steps:'));
    console.log(chalk.gray('  1. Commit the generated files:'));
    console.log(chalk.yellow('     git add . && git commit -m "Add desktop app support"'));
    console.log(chalk.gray('  2. Push to GitHub and create a release tag:'));
    console.log(chalk.yellow('     git tag v1.0.0 && git push origin v1.0.0'));
    console.log(chalk.gray('  3. The GitHub Action will automatically build your desktop app!'));
    console.log(chalk.gray('  4. Users can download and install your app, and it will auto-update'));

    console.log(chalk.blue('\n💡 To test locally:'));
    console.log(chalk.yellow('     npm run electron:dev'));

  } catch (error) {
    spinner.fail(chalk.red('Conversion failed'));
    throw error;
  }
}
