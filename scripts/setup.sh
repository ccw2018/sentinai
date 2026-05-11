#!/usr/bin/env bash
set -euo pipefail

echo "SentinAI setup"
echo "1. Install Rust, Solana CLI, Anchor CLI, and Node.js 20+ if they are missing."
echo "2. Run 'npm install' in the repo root, 'app', and 'auditor' if dependencies are not present."
echo "3. Copy .env.example to .env and fill in runtime values."
echo "4. Run 'cargo check -p sentinai' to validate the on-chain program locally."
echo "5. Run 'anchor build' once cargo-build-sbf is installed."
