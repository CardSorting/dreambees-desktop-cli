import chalk from 'chalk';
import ora from 'ora';
import { DreamBeesAPI } from '../api/dreambees-api';
import { getConfig } from '../utils/config';

export async function jobStatusCommand(jobId: string): Promise<void> {
  const spinner = ora('Checking job status...').start();

  try {
    const config = await getConfig();
    
    if (!config.apiKey) {
      spinner.stop();
      console.log(chalk.yellow('🔑 You need to login first. Run: dreambees-desktop login'));
      return;
    }

    const api = new DreamBeesAPI(config.apiKey, config.apiUrl);
    const jobStatus = await api.getJobStatus(jobId);

    spinner.succeed(chalk.green('Job status retrieved!'));

    console.log(chalk.blue('\n📋 Job Information:'));
    console.log(chalk.gray(`   Job ID: ${jobId}`));
    console.log(chalk.gray(`   Status: ${jobStatus.status}`));
    
    if (jobStatus.appName) {
      console.log(chalk.gray(`   App: ${jobStatus.appName}`));
    }
    
    if (jobStatus.version) {
      console.log(chalk.gray(`   Version: ${jobStatus.version}`));
    }
    
    if (jobStatus.platform) {
      console.log(chalk.gray(`   Platform: ${jobStatus.platform}`));
    }

    if (jobStatus.progress) {
      console.log(chalk.gray(`   Progress: ${jobStatus.progress}%`));
    }

    if (jobStatus.error) {
      console.log(chalk.red(`   Error: ${jobStatus.error}`));
    }

    if (jobStatus.createdAt) {
      console.log(chalk.gray(`   Created: ${new Date(jobStatus.createdAt).toLocaleString()}`));
    }

    if (jobStatus.completedAt) {
      console.log(chalk.gray(`   Completed: ${new Date(jobStatus.completedAt).toLocaleString()}`));
    }

    // Show status-specific messages
    switch (jobStatus.status) {
      case 'waiting':
        console.log(chalk.yellow('\n⏳ Job is waiting in queue...'));
        break;
      case 'active':
        console.log(chalk.blue('\n🔄 Job is currently processing...'));
        break;
      case 'completed':
        console.log(chalk.green('\n✅ Job completed successfully!'));
        if (jobStatus.downloadUrl) {
          console.log(chalk.blue('\n🎉 Your app is now live!'));
          console.log(chalk.gray(`   Download URL: ${jobStatus.downloadUrl}`));
        }
        break;
      case 'failed':
        console.log(chalk.red('\n❌ Job failed'));
        if (jobStatus.error) {
          console.log(chalk.red(`   Error: ${jobStatus.error}`));
        }
        break;
      default:
        console.log(chalk.gray(`\n📊 Status: ${jobStatus.status}`));
    }

  } catch (error) {
    spinner.fail(chalk.red('Failed to get job status'));
    
    if (error instanceof Error) {
      if (error.message.includes('401') || error.message.includes('unauthorized')) {
        console.log(chalk.red('\n❌ Authentication failed. Please login again.'));
        console.log(chalk.gray('   Run: dreambees-desktop login'));
      } else if (error.message.includes('404')) {
        console.log(chalk.red('\n❌ Job not found. Please check the job ID.'));
      } else {
        console.error(chalk.red('\nError:'), error.message);
      }
    } else {
      console.error(chalk.red('\nError:'), error);
    }
    
    throw error;
  }
}
