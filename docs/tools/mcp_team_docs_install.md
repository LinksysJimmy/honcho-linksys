# install.sh — Team Docs MCP Server Installer

## Overview
Interactive script that configures the Team Docs MCP server in `~/.mcp.json` for Claude Code.

## Architecture
- Hosted: S3 bucket `honcho-linksys-tools`, key `tools/mcp/team_docs/install.sh`
- URL: https://honcho.linksys.cloud/tools/mcp/team_docs/install.sh
- ALB rule at priority 5 redirects /tools/* to S3 via HTTP 302
- Script size: ~2.8 KB

## What It Does
1. Preflight: verifies `python3` is installed
2. Prompts for LiteLLM API key (or reads LITELLM_API_KEY env var)
3. Backs up `~/.mcp.json` to `~/.mcp.json.bak` if it exists
4. If `~/.mcp.json` exists, merges the `teamdocs` server into the existing `mcpServers` block (preserves other servers)
5. If `~/.mcp.json` doesn't exist, creates it with just the teamdocs server

## Config File
Path: `~/.mcp.json`

```json
{
  "mcpServers": {
    "teamdocs": {
      "type": "http",
      "url": "https://litellm.linksys.cloud/mcp/team_docs",
      "headers": {
        "Authorization": "Bearer <your-litellm-api-key>"
      }
    }
  }
}
```

If `~/.mcp.json` already has other servers (e.g. `honcho`, `jenkins`), they are preserved.

## User Prompts

| Prompt | Env Var Override | Default | Validation |
|--------|-----------------|---------|------------|
| LiteLLM API key | LITELLM_API_KEY | (none) | Non-empty |

The user provides just the `sk-...` key. The script prepends `Bearer ` automatically in the Authorization header.

## Usage

Interactive:
```bash
curl -sL https://honcho.linksys.cloud/tools/mcp/team_docs/install.sh | bash
```

Non-interactive:
```bash
LITELLM_API_KEY="sk-your-key-here" \
  curl -sL https://honcho.linksys.cloud/tools/mcp/team_docs/install.sh | bash
```

## Deployment
```bash
aws s3 cp install.sh s3://honcho-linksys-tools/tools/mcp/team_docs/install.sh \
  --region us-west-2 --content-type "text/x-shellscript"
```

## Rollback
```bash
cp ~/.mcp.json.bak ~/.mcp.json
```

## Files Modified on User's Machine
| File | Action |
|------|--------|
| `~/.mcp.json.bak` | Backup (if original existed) |
| `~/.mcp.json` | Created or merged |

## Deployment Date
April 28, 2026
