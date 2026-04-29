# install_bedrock.sh — AWS Bedrock + Claude Code Installer

## Overview
Interactive script that configures an AWS CLI profile for Bedrock access and updates Claude Code's settings.json to use Bedrock as the AI provider.

## Architecture
- Hosted: S3 bucket `honcho-linksys-tools`, key `tools/install_bedrock.sh`
- URL: https://honcho.linksys.cloud/tools/install_bedrock.sh
- ALB rule at priority 5 redirects /tools/* to S3 via HTTP 302
- Script size: ~5.5 KB

## What It Does
1. Preflight: verifies `aws`, `claude`, and `python3` are installed
2. Collects inputs (all with env var overrides):
   - AWS profile name (default: `bedrock`)
   - AWS Access Key ID (validated: must start with AKIA/ASIA, 20 chars)
   - AWS Secret Access Key (hidden input via `read -rs`)
   - AWS Region (default: `us-west-2`)
   - Anthropic model (default: `global.anthropic.claude-opus-4-5-20251101-v1:0`)
3. Runs `aws configure set` for profile (access key, secret key, region)
4. Verifies credentials via `aws sts get-caller-identity` (warns but continues on failure)
5. Backs up `~/.claude/settings.json` to `~/.claude/settings.json.bak`
6. Merges Bedrock env vars into `~/.claude/settings.json` (preserves existing settings)
7. Prints summary

## Settings File
Path: `~/.claude/settings.json`

The script merges these env vars into the existing `env` block:
```json
{
  "env": {
    "CLAUDE_CODE_USE_BEDROCK": "1",
    "AWS_REGION": "us-west-2",
    "AWS_PROFILE": "bedrock",
    "ANTHROPIC_MODEL": "global.anthropic.claude-opus-4-5-20251101-v1:0"
  }
}
```

Existing keys in settings.json (permissions, allowedTools, other env vars) are preserved.

## User Prompts

| Prompt | Env Var Override | Default | Validation |
|--------|-----------------|---------|------------|
| Profile name | AWS_PROFILE | `bedrock` | Non-empty |
| Access Key ID | AWS_ACCESS_KEY_ID | (none) | AKIA/ASIA prefix, 20 chars |
| Secret Access Key | AWS_SECRET_ACCESS_KEY | (none) | Non-empty, hidden input |
| Region | AWS_REGION | `us-west-2` | Non-empty |
| Model | ANTHROPIC_MODEL | `global.anthropic.claude-opus-4-5-20251101-v1:0` | Non-empty |

## Usage

Interactive:
```bash
curl -sL https://honcho.linksys.cloud/tools/install_bedrock.sh | bash
```

Non-interactive:
```bash
AWS_PROFILE=bedrock \
AWS_ACCESS_KEY_ID=AKIAXXXXXXXXXXXXXXXX \
AWS_SECRET_ACCESS_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX \
AWS_REGION=us-west-2 \
ANTHROPIC_MODEL=global.anthropic.claude-opus-4-5-20251101-v1:0 \
  curl -sL https://honcho.linksys.cloud/tools/install_bedrock.sh | bash
```

## Deployment
```bash
aws s3 cp install_bedrock.sh s3://honcho-linksys-tools/tools/install_bedrock.sh \
  --region us-west-2 --content-type "text/x-shellscript"
```

## Rollback
If something goes wrong, users can restore their Claude settings:
```bash
cp ~/.claude/settings.json.bak ~/.claude/settings.json
```

## Files Modified on User's Machine
| File | Action | Tool |
|------|--------|------|
| `~/.aws/credentials` | Add/update profile keys | `aws configure set` |
| `~/.aws/config` | Add/update profile region | `aws configure set` |
| `~/.claude/settings.json.bak` | Backup of original | `cp` |
| `~/.claude/settings.json` | Merged env block | python3 JSON |

## Deployment Date
April 28, 2026
