import fs from 'fs-extra';
import path from 'path';

export interface ElectronConfig {
  appName: string;
  version: string;
  nextJsPort: number;
}

export async function generateElectronFiles(projectPath: string, config: ElectronConfig): Promise<void> {
  const electronDir = path.join(projectPath, 'electron');
  
  // Create electron directory
  await fs.ensureDir(electronDir);

  // Generate main.js
  await fs.writeFile(
    path.join(electronDir, 'main.js'),
    generateMainJs(config)
  );

  // Generate preload.js
  await fs.writeFile(
    path.join(electronDir, 'preload.js'),
    generatePreloadJs()
  );

  // Generate package.json for electron
  await fs.writeFile(
    path.join(electronDir, 'package.json'),
    generateElectronPackageJson(config)
  );

  // Update main package.json
  await updateMainPackageJson(projectPath, config);

  // Generate electron builder config
  await fs.writeFile(
    path.join(projectPath, 'electron-builder.json'),
    generateElectronBuilderConfig(config)
  );
}

function generateMainJs(config: ElectronConfig): string {
  return `const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const { spawn, exec } = require('child_process');
const kill = require('tree-kill');
const portfinder = require('portfinder');

let mainWindow;
let nextProcess;
let nextPort = ${config.nextJsPort};

// DreamBees update server configuration
const DREAMBEES_API = 'https://dreambees.com/api';
const APP_NAME = '${config.appName}';

// Configure auto-updater
autoUpdater.setFeedURL({
  provider: 'generic',
  url: \`\${DREAMBEES_API}/check-update/\${APP_NAME}\`
});

autoUpdater.checkForUpdatesAndNotify();

// Handle update events
autoUpdater.on('update-available', () => {
  console.log('Update available');
});

autoUpdater.on('update-downloaded', () => {
  console.log('Update downloaded');
  autoUpdater.quitAndInstall();
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    icon: path.join(__dirname, 'assets/icon.png'), // Add your app icon
    title: '${config.appName}',
    show: false
  });

  // Start Next.js development server
  startNextJsServer();

  // Load the app once Next.js is ready
  setTimeout(() => {
    mainWindow.loadURL(\`http://localhost:\${nextPort}\`);
    mainWindow.show();
  }, 5000);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Handle external links
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

async function startNextJsServer() {
  try {
    // Find available port
    nextPort = await portfinder.getPortPromise({ port: ${config.nextJsPort} });
    
    console.log(\`Starting Next.js server on port \${nextPort}\`);
    
    // Start Next.js development server
    nextProcess = spawn('npm', ['run', 'dev', '--', '--port', nextPort.toString()], {
      cwd: path.join(__dirname, '..'),
      stdio: 'pipe'
    });

    nextProcess.stdout.on('data', (data) => {
      console.log(\`Next.js: \${data}\`);
    });

    nextProcess.stderr.on('data', (data) => {
      console.error(\`Next.js Error: \${data}\`);
    });

    nextProcess.on('close', (code) => {
      console.log(\`Next.js process exited with code \${code}\`);
    });

  } catch (error) {
    console.error('Failed to start Next.js server:', error);
  }
}

function cleanup() {
  if (nextProcess) {
    console.log('Cleaning up Next.js process...');
    kill(nextProcess.pid, 'SIGTERM', (err) => {
      if (err) {
        console.error('Error killing process:', err);
      }
    });
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  cleanup();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  cleanup();
});

// Handle app protocol for deep linking
app.setAsDefaultProtocolClient(APP_NAME);

// IPC handlers
ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('check-for-updates', async () => {
  try {
    const result = await autoUpdater.checkForUpdates();
    return result;
  } catch (error) {
    console.error('Update check failed:', error);
    return null;
  }
});

ipcMain.handle('quit-and-install', () => {
  autoUpdater.quitAndInstall();
});
`;
}

function generatePreloadJs(): string {
  return `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  quitAndInstall: () => ipcRenderer.invoke('quit-and-install'),
  platform: process.platform,
  arch: process.arch
});
`;
}

function generateElectronPackageJson(config: ElectronConfig): string {
  return JSON.stringify({
    name: `${config.appName}-electron`,
    version: config.version,
    description: `Desktop version of ${config.appName}`,
    main: 'main.js',
    scripts: {
      start: 'electron .',
      'build:win': 'electron-builder --win',
      'build:mac': 'electron-builder --mac',
      'build:linux': 'electron-builder --linux',
      'build:all': 'electron-builder --win --mac --linux'
    },
    dependencies: {
      'electron': '^27.0.0',
      'electron-updater': '^6.1.4',
      'tree-kill': '^1.2.2',
      'portfinder': '^1.0.32'
    },
    devDependencies: {
      'electron-builder': '^24.6.4'
    }
  }, null, 2);
}

function generateElectronBuilderConfig(config: ElectronConfig): string {
  return JSON.stringify({
    appId: `com.dreambees.${config.appName.toLowerCase()}`,
    productName: config.appName,
    directories: {
      output: 'dist-electron'
    },
    files: [
      'electron/**/*',
      'node_modules/**/*',
      'package.json',
      'next.config.*',
      '.next/**/*',
      'public/**/*'
    ],
    extraResources: [
      {
        from: 'node_modules',
        to: 'node_modules',
        filter: ['**/*']
      }
    ],
    win: {
      target: 'nsis',
      icon: 'electron/assets/icon.ico'
    },
    mac: {
      target: 'dmg',
      icon: 'electron/assets/icon.icns',
      category: 'public.app-category.productivity'
    },
    linux: {
      target: 'AppImage',
      icon: 'electron/assets/icon.png',
      category: 'Office'
    },
    nsis: {
      oneClick: false,
      allowToChangeInstallationDirectory: true
    },
    publish: {
      provider: 'generic',
      url: 'https://your-update-server.com/apps/'
    }
  }, null, 2);
}

async function updateMainPackageJson(projectPath: string, config: ElectronConfig): Promise<void> {
  const packageJsonPath = path.join(projectPath, 'package.json');
  const packageJson = await fs.readJson(packageJsonPath);

  // Add electron scripts
  packageJson.scripts = {
    ...packageJson.scripts,
    'electron:dev': 'cd electron && npm start',
    'electron:build': 'cd electron && npm run build:all',
    'electron:build:win': 'cd electron && npm run build:win',
    'electron:build:mac': 'cd electron && npm run build:mac',
    'electron:build:linux': 'cd electron && npm run build:linux'
  };

  // Add electron dependencies
  packageJson.devDependencies = {
    ...packageJson.devDependencies,
    'electron': '^27.0.0',
    'electron-builder': '^24.6.4',
    'electron-updater': '^6.1.4',
    'tree-kill': '^1.2.2',
    'portfinder': '^1.0.32'
  };

  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
}
