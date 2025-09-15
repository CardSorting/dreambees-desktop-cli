import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs-extra';
import chalk from 'chalk';
import { UpdateServer } from '../update-server/server';

export interface UpdateServerOptions {
  port: number;
  directory: string;
}

export async function startUpdateServer(options: UpdateServerOptions): Promise<void> {
  const server = new UpdateServer({
    port: options.port,
    appsDirectory: path.resolve(options.directory)
  });

  await server.start();
  
  console.log(chalk.green(`🚀 Update server running on http://localhost:${options.port}`));
  console.log(chalk.blue(`📁 Serving apps from: ${options.directory}`));
  console.log(chalk.gray('Press Ctrl+C to stop the server'));
}
