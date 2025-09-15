import chalk from 'chalk';
import ora from 'ora';
import { DreamBeesAPI } from '../api/dreambees-api';
import { getConfig } from '../utils/config';

export async function statusCommand(): Promise<void> {
  const spinner = ora('Checking your account status...').start();

  try {
    const config = await getConfig();
    
    if (!config.apiKey) {
      spinner.stop();
      console.log(chalk.yellow('🔑 You need to login first. Run: dreambees-desktop login'));
      return;
    }

    const api = new DreamBeesAPI(config.apiKey, config.apiUrl);
    const account = await api.getAccount();
    const apps = await api.getApps();

    spinner.succeed(chalk.green('Account status retrieved!'));

    console.log(chalk.blue('\n👤 Account Information:'));
    console.log(chalk.gray(`   Email: ${account.email}`));
    console.log(chalk.gray(`   Plan: ${account.plan}`));
    console.log(chalk.gray(`   Status: ${account.status}`));
    console.log(chalk.gray(`   Apps published: ${account.appsCount}/${account.maxApps}`));

    if (account.plan === 'PRO') {
      console.log(chalk.green(`   💳 Billing: $19/month (active)`));
    } else {
      console.log(chalk.yellow(`   💳 Billing: Free plan`));
    }

    if (apps.length > 0) {
      console.log(chalk.blue('\n📱 Published Apps:'));
      apps.forEach((app, index) => {
        console.log(chalk.gray(`   ${index + 1}. ${app.name} (${app.latestVersion})`));
        console.log(chalk.gray(`      Platforms: ${app.platforms.join(', ')}`));
        console.log(chalk.gray(`      Total versions: ${app.totalVersions}`));
        console.log(chalk.gray(`      Total downloads: ${app.totalDownloads}`));
        console.log(chalk.gray(`      Last updated: ${new Date(app.updatedAt).toLocaleDateString()}`));
        console.log('');
      });
    } else {
      console.log(chalk.blue('\n📱 No apps published yet'));
      console.log(chalk.gray('   Run: dreambees-desktop publish to publish your first app'));
    }

    if (account.plan === 'FREE' && account.appsCount >= 1) {
      console.log(chalk.yellow('\n💡 Upgrade to Pro to publish unlimited apps!'));
      console.log(chalk.gray('   Visit: https://dreambees.com/pricing'));
    }

  } catch (error) {
    spinner.fail(chalk.red('Failed to get account status'));
    
    if (error instanceof Error) {
      if (error.message.includes('401') || error.message.includes('unauthorized')) {
        console.log(chalk.red('\n❌ Authentication failed. Please login again.'));
        console.log(chalk.gray('   Run: dreambees-desktop login'));
      } else {
        console.error(chalk.red('\nError:'), error.message);
      }
    } else {
      console.error(chalk.red('\nError:'), error);
    }
    
    throw error;
  }
}
