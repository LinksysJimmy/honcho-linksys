# install2.sh — Honcho Plugin Installer with Workspace

## Overview
Same as install.sh but also prompts for a workspace name, storing it as a top-level key in ~/.honcho/config.json.

## Architecture
- Hosted: S3 bucket `honcho-linksys-tools`, key `tools/install2.sh`
- URL: https://honcho.linksys.cloud/tools/install2.sh
- ALB rule at priority 5 redirects /tools/* to S3 via HTTP 302
- Script size: ~3.6 KB

## What It Does
1. Preflight: verifies `claude` CLI is installed
2. Prompts for Honcho access token (or reads HONCHO_API_KEY env var)
3. Prompts for workspace name (or reads HONCHO_WORKSPACE env var)
4. Creates/updates ~/.honcho/config.json with apiKey, workspace, and endpoint baseUrl
5. If config exists, uses python3 to merge (preserves existing keys like sessions, peerName, hosts, etc.)
6. Falls back to overwriting if python3 not available
7. Runs `claude plugin marketplace add plastic-labs/claude-honcho`
8. Runs `claude plugin install honcho@honcho`

## Config File
Path: `~/.honcho/config.json`

```json
{
  "apiKey": "<token>",
  "workspace": "<workspace-name>",
  "endpoint": {
    "baseUrl": "https://honcho.linksys.cloud/v3"
  }
}
```

Example with full user config:
```json
{
  "peerName": "jimmy",
  "workspace": "devops",
  "sessions": {
    "/Users/jimmy/honcho-linksys": "jimmy-honcho-linksys"
  },
  "reasoningLevel": "medium",
  "observationMode": "unified",
  "apiKey": "eyJ...",
  "endpoint": {
    "baseUrl": "https://honcho.linksys.cloud/v3"
  },
  "hosts": {
    "claude_code": {
      "workspace": "devops"
    }
  },
  "globalOverride": true
}
```

## Usage

```bash
curl -sL https://honcho.linksys.cloud/tools/install2.sh | bash
```

Non-interactive:
```bash
HONCHO_API_KEY="your-token" HONCHO_WORKSPACE="devops" \
  curl -sL https://honcho.linksys.cloud/tools/install2.sh | bash
```

## Deployment
```bash
aws s3 cp install2.sh s3://honcho-linksys-tools/tools/install2.sh \
  --region us-west-2 --content-type "text/x-shellscript"
```

## Difference from install.sh
- Added workspace name prompt (HONCHO_WORKSPACE env var override)
- Writes `"workspace"` as top-level key in config.json
- Prints workspace in the done summary

## Files Modified on User's Machine
| File | Action |
|------|--------|
| `~/.honcho/config.json` | Created or merged |

## Deployment Date
April 28, 2026
