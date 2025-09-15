import chalk from 'chalk';
import ora from 'ora';
import inquirer from 'inquirer';
import { DreamBeesAPI } from '../api/dreambees-api';
import { saveConfig, getConfig } from '../utils/config';

export interface LoginOptions {
  apiKey?: string;
}

export async function loginCommand(options: LoginOptions): Promise<void> {
  const spinner = ora('Authenticating with DreamBees...').start();

  try {
    let apiKey = options.apiKey;
    
    if (!apiKey) {
      spinner.stop();
      const answers = await inquirer.prompt([
        {
          type: 'password',
          name: 'apiKey',
          message: 'Enter your DreamBees API key:',
          validate: (input: string) => {
            if (!input.trim()) {
              return 'API key is required';
            }
            return true;
          }
        }
      ]);
      apiKey = answers.apiKey;
      spinner.start();
    }

    // Test the API key
    const config = await getConfig();
    const api = new DreamBeesAPI(apiKey!, config.apiUrl);
    const account = await api.getAccount();

    // Save the API key
    await saveConfig({ apiKey });

    spinner.succeed(chalk.green('Successfully logged in!'));

    console.log(chalk.blue('\n👋 Welcome to DreamBees!'));
    console.log(chalk.gray(`   Account: ${account.email}`));
    console.log(chalk.gray(`   Plan: ${account.plan}`));
    console.log(chalk.gray(`   Status: ${account.status}`));
    console.log(chalk.gray(`   Apps: ${account.appsCount}/${account.maxApps}`));

    if (account.plan === 'FREE') {
      console.log(chalk.yellow('\n💡 Upgrade to Pro ($19/month) to publish unlimited apps!'));
      console.log(chalk.gray('   Visit: https://dreambees.com/pricing'));
    }

    console.log(chalk.blue('\n🚀 Next steps:'));
    console.log(chalk.gray('   1. Build your desktop app locally'));
    console.log(chalk.gray('   2. Run: dreambees-desktop publish'));
    console.log(chalk.gray('   3. Your app will auto-update for users!'));

  } catch (error) {
    spinner.fail(chalk.red('Login failed'));
    
    if (error instanceof Error) {
      if (error.message.includes('401') || error.message.includes('unauthorized')) {
        console.log(chalk.red('\n❌ Invalid API key. Please check your key and try again.'));
        console.log(chalk.gray('   Get your API key at: https://dreambees.com/dashboard'));
      } else {
        console.error(chalk.red('\nError:'), error.message);
      }
    } else {
      console.error(chalk.red('\nError:'), error);
    }
    
    throw error;
  }
}
