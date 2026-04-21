import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { Honcho } from "@honcho-ai/sdk";
import {
  loadConfig,
  saveConfig,
  saveRootField,
  getHonchoClientOptions,
  getSessionName,
  getEndpointInfo,
  getObservationMode,
  type HonchoCLAUDEConfig,
  type SessionStrategy,
  type ReasoningLevel,
  type ObservationMode,
} from "../config.js";
import { honchoSessionUrl } from "../styles.js";
import {
  getLastActiveCwd,
  clearIdCache,
  clearPeerCache,
  clearUserContextOnly,
  clearClaudeContextOnly,
} from "../cache.js";

const SESSION_AFFECTING_FIELDS = new Set([
  "workspace", "aiPeer", "peerName", "sessionStrategy", "sessionPeerPrefix", "observationMode",
]);

function handleGetConfig(cwd: string) {
  const cfg = loadConfig();
  const endpointInfo = cfg ? getEndpointInfo(cfg) : null;
  const sessionName = cfg ? getSessionName(cwd) : null;
  const sessionUrl = cfg && sessionName ? honchoSessionUrl(cfg.workspace, sessionName) : null;

  const current = cfg ? {
    workspace: cfg.workspace,
    session: sessionName,
    sessionUrl,
    peerName: cfg.peerName,
    aiPeer: cfg.aiPeer,
    endpoint: endpointInfo,
  } : null;

  return {
    content: [{
      type: "text",
      text: JSON.stringify({ current, configExists: !!cfg }, null, 2),
    }],
  };
}

function handleSetConfig(args: Record<string, unknown>) {
  const field = args.field;
  if (typeof field !== "string" || !field) {
    return {
      content: [{ type: "text", text: JSON.stringify({ success: false, error: "field must be a non-empty string" }) }],
      isError: true,
    };
  }
  const value = args.value;
  const confirm = args.confirm === true;

  if (["workspace"].includes(field) && !confirm) {
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ success: false, field, requiresConfirm: true }),
      }],
    };
  }

  const cfg = loadConfig();
  if (!cfg) {
    return {
      content: [{ type: "text", text: JSON.stringify({ success: false, error: "No config. Set HONCHO_API_KEY." }) }],
      isError: true,
    };
  }

  let previousValue: unknown;

  switch (field) {
    case "peerName":
      previousValue = cfg.peerName;
      cfg.peerName = String(value);
      saveRootField("peerName", cfg.peerName);
      clearPeerCache();
      clearUserContextOnly();
      cfg.sessions = {};
      break;
    case "aiPeer":
      previousValue = cfg.aiPeer;
      cfg.aiPeer = String(value);
      clearPeerCache();
      clearClaudeContextOnly();
      break;
    case "workspace":
      previousValue = cfg.workspace;
      cfg.workspace = String(value);
      clearIdCache();
      clearUserContextOnly();
      clearClaudeContextOnly();
      break;
    case "sessionStrategy":
      previousValue = cfg.sessionStrategy ?? "per-directory";
      cfg.sessionStrategy = String(value) as SessionStrategy;
      cfg.sessions = {};
      break;
    case "sessionPeerPrefix":
      previousValue = cfg.sessionPeerPrefix !== false;
      cfg.sessionPeerPrefix = Boolean(value);
      cfg.sessions = {};
      break;
    case "enabled":
      previousValue = cfg.enabled;
      cfg.enabled = Boolean(value);
      break;
    case "logging":
      previousValue = cfg.logging;
      cfg.logging = Boolean(value);
      break;
    case "saveMessages":
      previousValue = cfg.saveMessages;
      cfg.saveMessages = Boolean(value);
      break;
    case "reasoningLevel":
      previousValue = cfg.reasoningLevel ?? "medium";
      cfg.reasoningLevel = String(value) as ReasoningLevel;
      break;
    case "observationMode":
      previousValue = cfg.observationMode ?? "unified";
      cfg.observationMode = String(value) as ObservationMode;
      break;
    default:
      return {
        content: [{ type: "text", text: JSON.stringify({ success: false, error: `Unknown field: ${field}` }) }],
        isError: true,
      };
  }

  saveConfig(cfg);

  const restartWarning = SESSION_AFFECTING_FIELDS.has(field)
    ? "Restart Claude Code for this change to take effect."
    : undefined;

  return {
    content: [{
      type: "text",
      text: JSON.stringify({ success: true, field, previousValue, newValue: value, restartWarning }, null, 2),
    }],
  };
}

export async function runMcpServer(): Promise<void> {
  const config = loadConfig();
  if (!config) {
    console.error("[honcho-mcp] Not configured. Set HONCHO_API_KEY.");
    process.exit(1);
  }

  const server = new Server(
    { name: "honcho", version: "0.1.0" },
    { capabilities: { tools: {} } }
  );

  const honcho = new Honcho(getHonchoClientOptions(config));

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: "search",
          description: "Search across messages using semantic search. Defaults to the current session; use scope='workspace' to search across all sessions.",
          inputSchema: {
            type: "object",
            properties: {
              query: { type: "string", description: "Search query" },
              limit: { type: "number", description: "Max results (1-50)", default: 10 },
              scope: { type: "string", enum: ["session", "workspace"], description: "Search scope", default: "session" },
            },
            required: ["query"],
          },
        },
        {
          name: "chat",
          description: "Query Honcho's knowledge about the user using dialectic reasoning",
          inputSchema: {
            type: "object",
            properties: {
              query: { type: "string", description: "Natural language question about the user" },
              reasoning_level: { type: "string", enum: ["minimal", "low", "medium", "high", "max"], description: "Reasoning budget" },
            },
            required: ["query"],
          },
        },
        {
          name: "create_conclusion",
          description: "Save a key insight or biographical detail about the user to Honcho's memory",
          inputSchema: {
            type: "object",
            properties: {
              content: { type: "string", description: "The insight or fact to remember" },
            },
            required: ["content"],
          },
        },
        {
          name: "list_conclusions",
          description: "List conclusions Honcho has saved about the user.",
          inputSchema: {
            type: "object",
            properties: {
              page: { type: "number", description: "Page number (1-indexed)", default: 1 },
              size: { type: "number", description: "Results per page (max 50)", default: 20 },
            },
          },
        },
        {
          name: "delete_conclusion",
          description: "Delete a conclusion from Honcho's memory by ID.",
          inputSchema: {
            type: "object",
            properties: {
              id: { type: "string", description: "The conclusion ID to delete" },
            },
            required: ["id"],
          },
        },
        {
          name: "get_context",
          description: "Retrieve the full context object (representation + peer card) from Honcho.",
          inputSchema: {
            type: "object",
            properties: {
              max_conclusions: { type: "number", description: "Max conclusions to include (default: 25)", default: 25 },
            },
          },
        },
        {
          name: "get_representation",
          description: "Retrieve the user's representation string from Honcho.",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "get_config",
          description: "Get the current plugin configuration",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "set_config",
          description: "Update a plugin configuration field.",
          inputSchema: {
            type: "object",
            properties: {
              field: {
                type: "string",
                enum: [
                  "peerName", "aiPeer", "workspace", "sessionStrategy", "sessionPeerPrefix",
                  "enabled", "logging", "saveMessages", "reasoningLevel", "observationMode",
                ],
              },
              value: { description: "New value" },
              confirm: { type: "boolean", description: "Required for dangerous changes" },
            },
            required: ["field", "value"],
          },
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const cwd = getLastActiveCwd() || process.cwd();

    if (name === "get_config") return handleGetConfig(cwd);
    if (name === "set_config") return handleSetConfig(args as Record<string, unknown>);

    if (name === "list_conclusions" || name === "delete_conclusion") {
      try {
        const observationMode = getObservationMode(config);
        const scopePeer = observationMode === "unified"
          ? await honcho.peer(config.peerName)
          : await honcho.peer(config.aiPeer);
        const conclusionScope = scopePeer.conclusionsOf(config.peerName);

        if (name === "list_conclusions") {
          const page = (args?.page as number) ?? 1;
          const size = Math.min((args?.size as number) ?? 20, 100);
          const result = await conclusionScope.list({ page, size });
          const items = result.items.map((c: any) => ({
            id: c.id, content: c.content, createdAt: c.createdAt,
          }));
          return {
            content: [{ type: "text", text: JSON.stringify({ items, total: result.total, page: result.page, pages: result.pages }, null, 2) }],
          };
        }

        const id = args?.id as string;
        await conclusionScope.delete(id);
        return { content: [{ type: "text", text: `Deleted conclusion ${id}` }] };
      } catch (error) {
        return { content: [{ type: "text", text: `Error: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
      }
    }

    const sessionName = getSessionName(cwd);

    try {
      const session = await honcho.session(sessionName);
      const observationMode = getObservationMode(config);
      const userPeer = await honcho.peer(config.peerName);
      const aiPeer = observationMode === "directional" ? await honcho.peer(config.aiPeer) : null;
      const activePeer = observationMode === "unified" ? userPeer : aiPeer!;
      const chatTarget = observationMode === "unified" ? undefined : config.peerName;
      const contextTarget = observationMode === "unified" ? undefined : config.peerName;

      switch (name) {
        case "search": {
          const query = args?.query as string;
          const limit = (args?.limit as number) ?? 10;
          const scope = (args?.scope as string) ?? "session";
          const messages = scope === "workspace"
            ? await honcho.search(query, { limit })
            : await session.search(query, { limit });
          const results = messages.map((msg: any) => ({
            content: msg.content, peerId: msg.peer, createdAt: msg.createdAt || msg.created_at,
          }));
          return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
        }

        case "chat": {
          const query = args?.query as string;
          const reasoningLevel = (args?.reasoning_level as string) ?? config.reasoningLevel ?? "medium";
          const response = await activePeer.chat(query, {
            ...(chatTarget ? { target: chatTarget } : {}),
            session,
            reasoningLevel,
          });
          return { content: [{ type: "text", text: response ?? "No response from Honcho" }] };
        }

        case "create_conclusion": {
          const content = args?.content as string;
          const conclusions = await activePeer.conclusionsOf(config.peerName).create({
            content, sessionId: session.id,
          });
          return { content: [{ type: "text", text: `Saved conclusion: ${conclusions[0]?.content || content}` }] };
        }

        case "get_context": {
          const maxConclusions = (args?.max_conclusions as number) ?? 25;
          const ctx = await activePeer.context({
            ...(contextTarget ? { target: contextTarget } : {}),
            maxConclusions,
            includeMostFrequent: true,
          });
          return { content: [{ type: "text", text: JSON.stringify(ctx, null, 2) }] };
        }

        case "get_representation": {
          const rep = await activePeer.representation(
            contextTarget ? { target: contextTarget } : undefined
          );
          return { content: [{ type: "text", text: typeof rep === "string" ? rep : JSON.stringify(rep, null, 2) }] };
        }

        default:
          return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
      }
    } catch (error) {
      return { content: [{ type: "text", text: `Error: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
