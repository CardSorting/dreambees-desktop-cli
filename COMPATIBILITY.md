# CLI Compatibility with Next.js Webapp

This document describes the compatibility updates made to the DreamBees CLI to work with the Next.js webapp.

## Key Changes

### 1. API Base URL Configuration
- **Default**: `http://localhost:3000/api` (for local development)
- **Configurable**: Via `DREAMBEES_API_URL` environment variable or `dreambees-desktop config --api-url <url>`
- **Production**: Set to your deployed webapp URL

### 2. Updated API Endpoints
- **Account Info**: `/auth/account` (was `/account`)
- **Apps List**: `/apps` (unchanged)
- **Upload**: `/apps/upload` (unchanged)
- **Job Status**: `/jobs/{jobId}` (new)
- **Latest Version**: `/check-update/{appName}/latest` (new)

### 3. Queue-Based Upload System
The webapp uses a queue-based upload system instead of immediate processing:

1. **Upload Request**: Returns immediately with job ID
2. **Job Status**: Check progress via `/jobs/{jobId}`
3. **Completion**: Job status changes to `completed` when done

### 4. Updated Response Formats

#### Account Response
```typescript
{
  id: string;
  email: string;
  plan: 'FREE' | 'PRO';
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  appsCount: number;
  maxApps: number;
  createdAt: string;
}
```

#### Upload Response
```typescript
{
  success: boolean;
  message: string;
  jobId: string;
  status: string;
  estimatedTime: string;
}
```

#### App Response
```typescript
{
  id: string;
  name: string;
  description?: string;
  latestVersion: string;
  platforms: string[];
  totalVersions: number;
  totalDownloads: number;
  createdAt: string;
  updatedAt: string;
}
```

## New Commands

### `dreambees-desktop job <jobId>`
Check the status of an upload job.

### `dreambees-desktop config`
Configure CLI settings:
- `--api-url <url>`: Set the API URL

## Environment Variables

- `DREAMBEES_API_KEY`: Your API key
- `DREAMBEES_API_URL`: API base URL (default: `http://localhost:3000/api`)

## Usage Examples

### Local Development
```bash
# Set API URL for local development
dreambees-desktop config --api-url http://localhost:3000/api

# Login with your API key
dreambees-desktop login

# Publish an app (will wait for job completion)
dreambees-desktop publish --file ./dist/app.exe --name myapp --version 1.0.0

# Check job status manually
dreambees-desktop job <job-id>
```

### Production
```bash
# Set production API URL
export DREAMBEES_API_URL=https://your-webapp.vercel.app/api

# Or configure it
dreambees-desktop config --api-url https://your-webapp.vercel.app/api

# Use as normal
dreambees-desktop login
dreambees-desktop publish --file ./dist/app.exe --name myapp --version 1.0.0
```

## Migration Notes

1. **API Key**: No changes needed - same authentication method
2. **Upload Process**: Now includes job polling for completion
3. **Response Handling**: Updated to match webapp response formats
4. **Error Handling**: Enhanced for queue-based system

## Troubleshooting

### Connection Issues
- Verify API URL is correct: `dreambees-desktop config`
- Check if webapp is running: `curl http://localhost:3000/api/auth/account`

### Upload Issues
- Check job status: `dreambees-desktop job <job-id>`
- Verify file size limits (1GB max)
- Check user plan limits (FREE: 1 app, PRO: unlimited)

### Authentication Issues
- Re-login: `dreambees-desktop login`
- Verify API key is valid in webapp dashboard
