# DreamBees Desktop CLI

A powerful command-line tool that converts Next.js applications to desktop applications with automatic updates via the DreamBees platform.

## Features

- 🚀 **Convert Next.js to Desktop**: Transform your Next.js web apps into native desktop applications
- 🔄 **Automatic Updates**: Built-in update system powered by DreamBees cloud
- 📦 **Multi-Platform**: Support for Windows, macOS, and Linux
- ⚡ **Queue-Based Uploads**: Efficient file uploads with progress tracking
- 🔧 **Easy Configuration**: Simple setup and configuration management
- 📊 **Job Monitoring**: Real-time upload status and progress tracking

## Installation

### From Source

```bash
git clone <repository-url>
cd dreambees-desktop-cli
npm install
npm run build
npm link
```

### Global Installation

```bash
npm install -g dreambees-desktop-cli
```

## Quick Start

### 1. Configure API URL

```bash
# For local development
dreambees-desktop config --api-url http://localhost:3000/api

# For production
dreambees-desktop config --api-url https://your-webapp.vercel.app/api
```

### 2. Login

```bash
dreambees-desktop login
# Enter your API key when prompted
```

### 3. Convert Next.js App

```bash
dreambees-desktop convert --path ./my-nextjs-app --name "My Desktop App"
```

### 4. Publish Desktop App

```bash
dreambees-desktop publish --file ./dist/app.exe --name "My Desktop App" --version "1.0.0"
```

## Commands

### `convert [options]`

Convert a Next.js app to a desktop application.

**Options:**
- `-p, --path <path>`: Path to the Next.js project (default: current directory)
- `-n, --name <name>`: Name of the desktop app
- `-v, --version <version>`: Version of the desktop app (default: 1.0.0)
- `--no-git`: Skip git integration
- `--no-github-action`: Skip GitHub Action setup

**Example:**
```bash
dreambees-desktop convert --path ./my-app --name "My App" --version "2.0.0"
```

### `publish [options]`

Publish your built desktop app to DreamBees cloud for updates.

**Options:**
- `-f, --file <file>`: Path to the built app file (.exe, .dmg, .deb)
- `-n, --name <name>`: Name of the app
- `-v, --version <version>`: Version of the app
- `-p, --platform <platform>`: Platform (win, mac, linux)
- `--api-key <key>`: Your DreamBees API key
- `--notes <notes>`: Release notes for this version

**Example:**
```bash
dreambees-desktop publish --file ./dist/app.exe --name "My App" --version "1.0.0" --notes "Initial release"
```

### `login [options]`

Login to your DreamBees account.

**Options:**
- `--api-key <key>`: Your API key

**Example:**
```bash
dreambees-desktop login --api-key your-api-key-here
```

### `status`

Check your account status and published apps.

**Example:**
```bash
dreambees-desktop status
```

### `job <jobId>`

Check the status of an upload job.

**Example:**
```bash
dreambees-desktop job 12345
```

### `config [options]`

Configure CLI settings.

**Options:**
- `--api-url <url>`: Set the API URL

**Examples:**
```bash
# Set API URL
dreambees-desktop config --api-url http://localhost:3000/api

# Show current configuration
dreambees-desktop config
```

## Configuration

### Environment Variables

- `DREAMBEES_API_KEY`: Your API key
- `DREAMBEES_API_URL`: API base URL (default: `http://localhost:3000/api`)

### Config File

The CLI stores configuration in `~/.dreambees/config.json`:

```json
{
  "apiKey": "your-api-key",
  "apiUrl": "http://localhost:3000/api",
  "lastLogin": "2024-01-01T00:00:00.000Z"
}
```

## API Compatibility

This CLI is designed to work with the DreamBees Next.js webapp. See [COMPATIBILITY.md](./COMPATIBILITY.md) for detailed information about API endpoints and response formats.

### Supported Platforms

- **Windows**: `.exe` files
- **macOS**: `.dmg` files  
- **Linux**: `.deb` and `.AppImage` files

### File Size Limits

- **Free Plan**: 100MB per file
- **Pro Plan**: 1GB per file

## Development

### Prerequisites

- Node.js 16.0.0 or higher
- TypeScript 5.3.2 or higher

### Setup

```bash
git clone <repository-url>
cd dreambees-desktop-cli
npm install
```

### Build

```bash
npm run build
```

### Development Mode

```bash
npm run dev
```

### Testing

```bash
npm test
```

### Linting

```bash
npm run lint
```

## Project Structure

```
src/
├── api/                 # API client
│   └── dreambees-api.ts
├── commands/            # CLI commands
│   ├── convert.ts
│   ├── publish.ts
│   ├── login.ts
│   ├── status.ts
│   ├── job-status.ts
│   └── config.ts
├── generators/          # Code generators
│   ├── electron.ts
│   └── github-action.ts
├── update-server/       # Update server
│   ├── app-manager.ts
│   ├── release-manager.ts
│   └── server.ts
├── utils/               # Utilities
│   ├── config.ts
│   ├── git.ts
│   ├── port-manager.ts
│   └── validate.ts
└── cli.ts              # Main CLI entry point
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Add tests if applicable
5. Commit your changes: `git commit -am 'Add feature'`
6. Push to the branch: `git push origin feature-name`
7. Submit a pull request

## License

MIT License - see [LICENSE](./LICENSE) file for details.

## Support

- 📧 Email: support@dreambees.com
- 📖 Documentation: [COMPATIBILITY.md](./COMPATIBILITY.md)
- 🐛 Issues: [GitHub Issues](https://github.com/your-org/dreambees-desktop-cli/issues)

## Changelog

### v1.0.0
- Initial release
- Next.js to desktop conversion
- Queue-based upload system
- Multi-platform support
- Automatic update system
