#!/bin/bash

# DreamBees-Desk Setup Script

echo "🚀 Setting up DreamBees-Desk..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 16+ first."
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 16 ]; then
    echo "❌ Node.js version 16+ is required. Current version: $(node -v)"
    exit 1
fi

echo "✅ Node.js $(node -v) detected"

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Build the project
echo "🔨 Building the project..."
npm run build

# Run tests
echo "🧪 Running tests..."
npm test

echo "✅ DreamBees-Desk setup complete!"
echo ""
echo "🎯 Next steps:"
echo "  1. Test the CLI: npx dreambees-desk --help"
echo "  2. Try the example: cd examples/nextjs-app && npx dreambees-desk convert"
echo "  3. Start the update server: npx dreambees-desk update-server"
echo ""
echo "📚 Documentation: See README.md for detailed usage instructions"
