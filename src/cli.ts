#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { convertCommand } from './commands/convert';
import { version } from '../package.json';

const program = new Command();

program
  .name('dreambees-desk')
  .description('Convert Next.js apps to desktop applications with automatic updates')
  .version(version);

program
  .command('convert')
  .description('Convert a Next.js app to a desktop application')
  .option('-p, --path <path>', 'Path to the Next.js project', '.')
  .option('-n, --name <name>', 'Name of the desktop app')
  .option('-v, --version <version>', 'Version of the desktop app', '1.0.0')
  .option('--no-git', 'Skip git integration')
  .option('--no-github-action', 'Skip GitHub Action setup')
  .action(async (options) => {
    try {
      await convertCommand(options);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('publish')
  .description('Publish your built desktop app to DreamBees cloud for updates')
  .option('-f, --file <file>', 'Path to the built app file (.exe, .dmg, .deb)')
  .option('-n, --name <name>', 'Name of the app')
  .option('-v, --version <version>', 'Version of the app')
  .option('-p, --platform <platform>', 'Platform (win, mac, linux)')
  .option('--api-key <key>', 'Your DreamBees API key')
  .option('--notes <notes>', 'Release notes for this version')
  .action(async (options) => {
    try {
      const { publishCommand } = await import('./commands/publish');
      await publishCommand(options);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('login')
  .description('Login to your DreamBees account')
  .option('--api-key <key>', 'Your API key')
  .action(async (options) => {
    try {
      const { loginCommand } = await import('./commands/login');
      await loginCommand(options);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('status')
  .description('Check your account status and published apps')
  .action(async () => {
    try {
      const { statusCommand } = await import('./commands/status');
      await statusCommand();
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('job <jobId>')
  .description('Check the status of an upload job')
  .action(async (jobId) => {
    try {
      const { jobStatusCommand } = await import('./commands/job-status');
      await jobStatusCommand(jobId);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('config')
  .description('Configure CLI settings')
  .option('--api-url <url>', 'Set the API URL (e.g., http://localhost:3000/api)')
  .action(async (options) => {
    try {
      const { configCommand } = await import('./commands/config');
      await configCommand(options);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
