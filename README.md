# honcho-linksys

Persistent memory for Claude Code sessions via [honcho.linksys.cloud](https://honcho.linksys.cloud).

## Install

```
export HONCHO_API_KEY="hch-your-key"
```

Then in Claude Code:

```
/plugin marketplace add LinksysJimmy/honcho-linksys
/plugin install honcho-linksys@honcho-linksys
```

Restart Claude Code. That's it.

## What it does

- Saves your conversation context to Honcho between sessions
- Injects relevant memory into each prompt automatically
- Tracks git state changes, tool usage, and session summaries
- Provides MCP tools: `search`, `chat`, `create_conclusion`, `list_conclusions`, `delete_conclusion`, `get_context`, `get_representation`

## Requirements

- [Bun](https://bun.sh) runtime
- `HONCHO_API_KEY` environment variable

## Configuration

Optional env vars:

- `HONCHO_PEER_NAME` — your name (defaults to `$USER`)
- `HONCHO_WORKSPACE` — workspace name (defaults to `claude_code`)

Config file at `~/.honcho/config.json` is created automatically.
