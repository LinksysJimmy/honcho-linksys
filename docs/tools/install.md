# install.sh — Honcho Plugin Installer

## Overview
Interactive script that installs the Honcho Claude Code plugin and configures ~/.honcho/config.json with the user's API key.

## Architecture
- Hosted: S3 bucket `honcho-linksys-tools`, key `tools/install.sh`
- URL: https://honcho.linksys.cloud/tools/install.sh
- ALB rule at priority 5 redirects /tools/* to S3 via HTTP 302
- Script size: ~3 KB

## What It Does
1. Preflight: verifies `claude` CLI is installed
2. Prompts for Honcho access token (or reads HONCHO_API_KEY env var)
3. Creates/updates ~/.honcho/config.json with apiKey and endpoint baseUrl
4. If config exists, uses python3 to merge (preserves existing keys like sessions, peerName, etc.)
5. Falls back to overwriting if python3 not available
6. Runs `claude plugin marketplace add plastic-labs/claude-honcho`
7. Runs `claude plugin install honcho@honcho`

## Config File
Path: `~/.honcho/config.json`

```json
{
  "apiKey": "<token>",
  "endpoint": {
    "baseUrl": "https://honcho.linksys.cloud/v3"
  }
}
```

## Usage

```bash
curl -sL https://honcho.linksys.cloud/tools/install.sh | bash
```

Non-interactive:
```bash
HONCHO_API_KEY="your-token-here" curl -sL https://honcho.linksys.cloud/tools/install.sh | bash
```

## Deployment
```bash
aws s3 cp install.sh s3://honcho-linksys-tools/tools/install.sh \
  --region us-west-2 --content-type "text/x-shellscript"
```

## Files Modified on User's Machine
| File | Action |
|------|--------|
| `~/.honcho/config.json` | Created or merged |

## Deployment Date
April 21, 2026
