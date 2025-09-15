import chalk from 'chalk';
import { getConfig, saveConfig } from '../utils/config';

export interface ConfigOptions {
  apiUrl?: string;
}

export async function configCommand(options: ConfigOptions): Promise<void> {
  try {
    const config = await getConfig();

    if (options.apiUrl) {
      await saveConfig({ apiUrl: options.apiUrl });
      console.log(chalk.green('✅ API URL updated successfully!'));
      console.log(chalk.gray(`   New API URL: ${options.apiUrl}`));
    } else {
      // Show current configuration
      console.log(chalk.blue('\n⚙️  Current Configuration:'));
      console.log(chalk.gray(`   API URL: ${config.apiUrl || 'http://localhost:3000/api (default)'}`));
      console.log(chalk.gray(`   API Key: ${config.apiKey ? '***' + config.apiKey.slice(-4) : 'Not set'}`));
      console.log(chalk.gray(`   Last Login: ${config.lastLogin || 'Never'}`));
      
      console.log(chalk.blue('\n💡 Usage:'));
      console.log(chalk.gray('   dreambees-desktop config --api-url <url>  # Set API URL'));
      console.log(chalk.gray('   dreambees-desktop config                 # Show current config'));
    }

  } catch (error) {
    console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
    throw error;
  }
}
