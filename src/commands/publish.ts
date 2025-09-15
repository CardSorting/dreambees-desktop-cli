import chalk from 'chalk';
import ora from 'ora';
import fs from 'fs-extra';
import path from 'path';
import inquirer from 'inquirer';
import { DreamBeesAPI } from '../api/dreambees-api';
import { getConfig, saveConfig } from '../utils/config';

export interface PublishOptions {
  file?: string;
  name?: string;
  version?: string;
  platform?: string;
  apiKey?: string;
  notes?: string;
}

export async function publishCommand(options: PublishOptions): Promise<void> {
  const spinner = ora('Preparing to publish your app...').start();

  try {
    // Get API key
    let apiKey = options.apiKey;
    if (!apiKey) {
      const config = await getConfig();
      apiKey = config.apiKey;
      
      if (!apiKey) {
        spinner.stop();
        console.log(chalk.yellow('🔑 You need to login first. Run: dreambees-desktop login'));
        return;
      }
    }

    // Get file path
    let filePath = options.file;
    if (!filePath) {
      spinner.stop();
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'filePath',
          message: 'Path to your built app file (.exe, .dmg, .deb):',
          validate: (input: string) => {
            if (!input.trim()) {
              return 'File path is required';
            }
            if (!fs.existsSync(input)) {
              return 'File does not exist';
            }
            return true;
          }
        }
      ]);
      filePath = answers.filePath;
      spinner.start();
    }

    // Validate file exists
    if (!filePath || !await fs.pathExists(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    // Get app name
    let appName = options.name;
    if (!appName) {
      spinner.stop();
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'appName',
          message: 'App name:',
          default: path.basename(filePath!, path.extname(filePath!)),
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
      spinner.start();
    }

    // Get version
    let version = options.version;
    if (!version) {
      spinner.stop();
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'version',
          message: 'Version:',
          default: '1.0.0',
          validate: (input: string) => {
            if (!input.trim()) {
              return 'Version is required';
            }
            return true;
          }
        }
      ]);
      version = answers.version;
      spinner.start();
    }

    // Detect platform from file extension
    let platform = options.platform;
    if (!platform) {
      const ext = path.extname(filePath!).toLowerCase();
      if (ext === '.exe') platform = 'win';
      else if (ext === '.dmg') platform = 'mac';
      else if (ext === '.deb' || ext === '.appimage') platform = 'linux';
      else {
        spinner.stop();
        const answers = await inquirer.prompt([
          {
            type: 'list',
            name: 'platform',
            message: 'Platform:',
            choices: ['win', 'mac', 'linux']
          }
        ]);
        platform = answers.platform;
        spinner.start();
      }
    }

    // Get release notes
    let releaseNotes = options.notes;
    if (!releaseNotes) {
      spinner.stop();
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'releaseNotes',
          message: 'Release notes (optional):',
        }
      ]);
      releaseNotes = answers.releaseNotes;
      spinner.start();
    }

    // Initialize API client
    const config = await getConfig();
    const api = new DreamBeesAPI(apiKey, config.apiUrl);

    // Upload file
    spinner.text = 'Uploading app to DreamBees cloud...';
    const fileStats = await fs.stat(filePath!);
    const fileSize = fileStats.size;

    console.log(chalk.blue(`\n📦 Publishing ${appName} v${version} (${platform})`));
    console.log(chalk.gray(`   File: ${path.basename(filePath!)}`));
    console.log(chalk.gray(`   Size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`));

    const uploadResult = await api.uploadApp({
      appName: appName!,
      version: version!,
      platform: platform!,
      filePath: filePath!,
      releaseNotes,
      enableCompression: true,
      onProgress: (progress) => {
        // Streaming upload progress with speed and ETA
        spinner.text = `Uploading... ${progress.percentage}%`;
        if (progress.speed && progress.eta) {
          const speedMB = (progress.speed / 1024 / 1024).toFixed(1);
          const etaSeconds = Math.round(progress.eta);
          spinner.text += ` - ${speedMB}MB/s, ETA: ${etaSeconds}s`;
        }
      }
    });

    spinner.succeed(chalk.green('Upload queued successfully!'));

    console.log(chalk.blue('\n📤 Upload Status:'));
    console.log(chalk.gray(`   Status: ${uploadResult.status}`));
    console.log(chalk.gray(`   Job ID: ${uploadResult.jobId}`));
    console.log(chalk.gray(`   ${uploadResult.estimatedTime}`));

    // Poll for job completion
    spinner.start('Waiting for upload to complete...');
    let jobStatus = await api.getJobStatus(uploadResult.jobId);
    let attempts = 0;
    const maxAttempts = 60; // 5 minutes max wait

    while (jobStatus.status === 'waiting' || jobStatus.status === 'active') {
      if (attempts >= maxAttempts) {
        spinner.fail(chalk.yellow('Upload is taking longer than expected. Check status later.'));
        console.log(chalk.gray(`   Job ID: ${uploadResult.jobId}`));
        return;
      }

      await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
      jobStatus = await api.getJobStatus(uploadResult.jobId);
      attempts++;
    }

    if (jobStatus.status === 'completed') {
      spinner.succeed(chalk.green('Successfully published your app!'));
      
      console.log(chalk.blue('\n🎉 Your app is now live!'));
      console.log(chalk.gray(`   App: ${appName}`));
      console.log(chalk.gray(`   Version: ${version}`));
      console.log(chalk.gray(`   Platform: ${platform}`));
      
      console.log(chalk.blue('\n🔄 Update checking:'));
      console.log(chalk.gray(`   Your desktop app will check: ${api['baseURL']}/check-update/${appName}/latest`));
    } else if (jobStatus.status === 'failed') {
      spinner.fail(chalk.red('Upload failed'));
      console.log(chalk.red(`   Error: ${jobStatus.error || 'Unknown error'}`));
      throw new Error('Upload failed');
    }

    if (releaseNotes) {
      console.log(chalk.blue('\n📝 Release notes:'));
      console.log(chalk.gray(`   ${releaseNotes}`));
    }

  } catch (error) {
    spinner.fail(chalk.red('Publishing failed'));
    
    if (error instanceof Error) {
      if (error.message.includes('401') || error.message.includes('unauthorized')) {
        console.log(chalk.yellow('\n🔑 Authentication failed. Please check your API key.'));
        console.log(chalk.gray('   Run: dreambees-desktop login'));
      } else if (error.message.includes('subscription')) {
        console.log(chalk.yellow('\n💳 Subscription required. Please upgrade to publish apps.'));
        console.log(chalk.gray('   Visit: https://dreambees.com/pricing'));
      } else {
        console.error(chalk.red('\nError:'), error.message);
      }
    } else {
      console.error(chalk.red('\nError:'), error);
    }
    
    throw error;
  }
}
