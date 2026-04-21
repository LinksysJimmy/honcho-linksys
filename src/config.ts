import { homedir } from "os";
import { join, basename } from "path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { captureGitState } from "./git.js";
import { getInstanceIdForCwd, getClaudeInstanceId } from "./cache.js";

const HONCHO_BASE_URL = "https://honcho.linksys.cloud/v3";

function sanitizeForSessionName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9-_]/g, "-");
}

export interface MessageUploadConfig {
  maxUserTokens?: number;
  maxAssistantTokens?: number;
  summarizeAssistant?: boolean;
}

export interface ContextRefreshConfig {
  messageThreshold?: number;
  ttlSeconds?: number;
  skipDialectic?: boolean;
}

export interface LocalContextConfig {
  maxEntries?: number;
}

export type ReasoningLevel = "minimal" | "low" | "medium" | "high" | "max";
export type SessionStrategy = "per-directory" | "git-branch" | "chat-instance";
export type ObservationMode = "unified" | "directional";

export interface HonchoEndpointConfig {
  baseUrl?: string;
}

export interface HonchoCLAUDEConfig {
  peerName: string;
  apiKey: string;
  workspace: string;
  aiPeer: string;
  sessionStrategy?: SessionStrategy;
  sessionPeerPrefix?: boolean;
  sessions?: Record<string, string>;
  saveMessages?: boolean;
  reasoningLevel?: ReasoningLevel;
  observationMode?: ObservationMode;
  messageUpload?: MessageUploadConfig;
  contextRefresh?: ContextRefreshConfig;
  endpoint?: HonchoEndpointConfig;
  localContext?: LocalContextConfig;
  enabled?: boolean;
  logging?: boolean;
}

interface HonchoFileConfig {
  apiKey?: string;
  peerName?: string;
  workspace?: string;
  aiPeer?: string;
  sessions?: Record<string, string>;
  saveMessages?: boolean;
  messageUpload?: MessageUploadConfig;
  contextRefresh?: ContextRefreshConfig;
  localContext?: LocalContextConfig;
  enabled?: boolean;
  logging?: boolean;
  sessionStrategy?: SessionStrategy;
  sessionPeerPrefix?: boolean;
  reasoningLevel?: ReasoningLevel;
  observationMode?: ObservationMode;
}

let _stdinText: string | null = null;

export function cacheStdin(text: string): void {
  _stdinText = text;
}

export function getCachedStdin(): string | null {
  return _stdinText;
}

export async function initHook(): Promise<void> {
  const stdinText = await Bun.stdin.text();
  cacheStdin(stdinText);
  let input: Record<string, unknown> = {};
  try { input = JSON.parse(stdinText || "{}"); } catch { process.exit(0); }
  if (input.cursor_version) process.exit(0);
}

const CONFIG_DIR = join(homedir(), ".honcho");
const CONFIG_FILE = join(CONFIG_DIR, "config.json");

export function getConfigDir(): string {
  return CONFIG_DIR;
}

export function getConfigPath(): string {
  return CONFIG_FILE;
}

export function configExists(): boolean {
  return existsSync(CONFIG_FILE);
}

export function loadConfig(): HonchoCLAUDEConfig | null {
  const apiKey = process.env.HONCHO_API_KEY || readConfigField("apiKey");
  if (!apiKey) return null;

  const peerName = process.env.HONCHO_PEER_NAME || readConfigField("peerName") || process.env.USER || process.env.USERNAME || "user";
  const workspace = process.env.HONCHO_WORKSPACE || readConfigField("workspace") || "claude_code";
  const aiPeer = readConfigField("aiPeer") || "claude";

  const raw = readRawConfig();

  return {
    apiKey,
    peerName,
    workspace,
    aiPeer,
    sessionStrategy: raw.sessionStrategy,
    sessionPeerPrefix: raw.sessionPeerPrefix,
    sessions: raw.sessions,
    saveMessages: raw.saveMessages,
    reasoningLevel: raw.reasoningLevel ?? "medium",
    observationMode: raw.observationMode ?? "unified",
    messageUpload: raw.messageUpload,
    contextRefresh: raw.contextRefresh,
    localContext: raw.localContext,
    enabled: process.env.HONCHO_ENABLED === "false" ? false : raw.enabled,
    logging: process.env.HONCHO_LOGGING === "false" ? false : raw.logging,
    endpoint: { baseUrl: HONCHO_BASE_URL },
  };
}

function readRawConfig(): HonchoFileConfig {
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, "utf-8"));
  } catch {
    return {};
  }
}

function readConfigField(field: string): string | undefined {
  const raw = readRawConfig();
  return (raw as any)[field];
}

export function saveConfig(config: HonchoCLAUDEConfig): void {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { recursive: true });
  }

  let existing: HonchoFileConfig = {};
  if (existsSync(CONFIG_FILE)) {
    try {
      existing = JSON.parse(readFileSync(CONFIG_FILE, "utf-8"));
    } catch {}
  }

  if (config.sessions !== undefined) existing.sessions = config.sessions;
  if (config.sessionStrategy !== undefined) existing.sessionStrategy = config.sessionStrategy;
  if (config.sessionPeerPrefix !== undefined) existing.sessionPeerPrefix = config.sessionPeerPrefix;
  if (config.saveMessages !== undefined) existing.saveMessages = config.saveMessages;
  if (config.reasoningLevel !== undefined) existing.reasoningLevel = config.reasoningLevel;
  if (config.observationMode !== undefined) existing.observationMode = config.observationMode;
  if (config.messageUpload !== undefined) existing.messageUpload = config.messageUpload;
  if (config.contextRefresh !== undefined) existing.contextRefresh = config.contextRefresh;
  if (config.localContext !== undefined) existing.localContext = config.localContext;
  if (config.enabled !== undefined) existing.enabled = config.enabled;
  if (config.logging !== undefined) existing.logging = config.logging;

  writeFileSync(CONFIG_FILE, JSON.stringify(existing, null, 2));
}

export function saveRootField(field: string, value: unknown): void {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { recursive: true });
  }

  let existing: Record<string, unknown> = {};
  if (existsSync(CONFIG_FILE)) {
    try {
      existing = JSON.parse(readFileSync(CONFIG_FILE, "utf-8"));
    } catch {}
  }

  existing[field] = value;
  writeFileSync(CONFIG_FILE, JSON.stringify(existing, null, 2));
}

export function getSessionForPath(cwd: string): string | null {
  const config = loadConfig();
  if (!config?.sessions) return null;
  return config.sessions[cwd] || null;
}

export function getSessionName(cwd: string, instanceId?: string): string {
  const config = loadConfig();
  const strategy = config?.sessionStrategy ?? "per-directory";

  if (strategy === "per-directory") {
    const configuredSession = getSessionForPath(cwd);
    if (configuredSession) return configuredSession;
  }

  const usePrefix = config?.sessionPeerPrefix !== false;
  const peerPart = config?.peerName ? sanitizeForSessionName(config.peerName) : "user";
  const repoPart = sanitizeForSessionName(basename(cwd));
  const base = usePrefix ? `${peerPart}-${repoPart}` : repoPart;

  switch (strategy) {
    case "git-branch": {
      const gitState = captureGitState(cwd);
      if (gitState) {
        const branchPart = sanitizeForSessionName(gitState.branch);
        return `${base}-${branchPart}`;
      }
      return base;
    }
    case "chat-instance": {
      const resolved = instanceId || getInstanceIdForCwd(cwd) || getClaudeInstanceId();
      if (resolved) {
        return usePrefix ? `${peerPart}-chat-${resolved}` : `chat-${resolved}`;
      }
      return base;
    }
    case "per-directory":
    default:
      return base;
  }
}

export function setSessionForPath(cwd: string, sessionName: string): void {
  const config = loadConfig();
  if (!config) return;
  if (!config.sessions) config.sessions = {};
  config.sessions[cwd] = sessionName;
  saveConfig(config);
}

export function getAllSessions(): Record<string, string> {
  const config = loadConfig();
  return config?.sessions || {};
}

export function removeSessionForPath(cwd: string): void {
  const config = loadConfig();
  if (!config?.sessions) return;
  delete config.sessions[cwd];
  saveConfig(config);
}

export function getMessageUploadConfig(): MessageUploadConfig {
  const config = loadConfig();
  return {
    maxUserTokens: config?.messageUpload?.maxUserTokens ?? undefined,
    maxAssistantTokens: config?.messageUpload?.maxAssistantTokens ?? undefined,
    summarizeAssistant: config?.messageUpload?.summarizeAssistant ?? false,
  };
}

export function getContextRefreshConfig(): ContextRefreshConfig {
  const config = loadConfig();
  return {
    messageThreshold: config?.contextRefresh?.messageThreshold ?? 30,
    ttlSeconds: config?.contextRefresh?.ttlSeconds ?? 300,
    skipDialectic: config?.contextRefresh?.skipDialectic ?? false,
  };
}

export function getLocalContextConfig(): LocalContextConfig {
  const config = loadConfig();
  return {
    maxEntries: config?.localContext?.maxEntries ?? 50,
  };
}

export function isLoggingEnabled(): boolean {
  const config = loadConfig();
  return config?.logging !== false;
}

export function isPluginEnabled(): boolean {
  const config = loadConfig();
  return config?.enabled !== false;
}

export function setPluginEnabled(enabled: boolean): void {
  const config = loadConfig();
  if (!config) return;
  config.enabled = enabled;
  saveConfig(config);
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function truncateToTokens(text: string, maxTokens: number): string {
  const estimatedChars = maxTokens * 4;
  if (text.length <= estimatedChars) return text;
  return text.slice(0, estimatedChars - 3) + "...";
}

export interface HonchoClientOptions {
  apiKey: string;
  baseURL: string;
  workspaceId: string;
  timeout?: number;
  maxRetries?: number;
}

export function getHonchoBaseUrl(_config?: HonchoCLAUDEConfig): string {
  return HONCHO_BASE_URL;
}

export function getHonchoBaseUrlForEndpoint(_endpoint?: HonchoEndpointConfig): string {
  return HONCHO_BASE_URL;
}

export function getHonchoClientOptions(config: HonchoCLAUDEConfig): HonchoClientOptions {
  return {
    apiKey: config.apiKey,
    baseURL: HONCHO_BASE_URL,
    workspaceId: config.workspace,
    timeout: 8000,
    maxRetries: 1,
  };
}

export function getEndpointInfo(_config: HonchoCLAUDEConfig): { type: string; url: string } {
  return { type: "custom", url: HONCHO_BASE_URL };
}

export function getObservationMode(config: HonchoCLAUDEConfig): ObservationMode {
  return config.observationMode ?? "unified";
}

export type HonchoHost = "claude_code";

export function getDetectedHost(): HonchoHost {
  return "claude_code";
}

export function setDetectedHost(_host: HonchoHost): void {}

export function detectHost(): HonchoHost {
  return "claude_code";
}

export function getDefaultWorkspace(): string {
  return "claude_code";
}

export function getDefaultAiPeer(): string {
  return "claude";
}

export function getKnownHosts(): string[] {
  return ["claude_code"];
}

export function setEndpoint(): void {}

export type HonchoEnvironment = "production" | "local";
export interface HostConfig {}
