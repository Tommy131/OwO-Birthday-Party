import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Logger } from "./logger.js";

export interface AppConfig {
  host: string;
  port: number;
  trustProxy: boolean;
  appBaseUrl: string;
  publicServerUrl: string;
  nodeEnv: "development" | "test" | "production";
  oidcIssuerUrl: string;
  oidcClientId: string;
  oidcClientSecret: string;
  oidcRedirectUri: string;
  oidcPostLogoutRedirectUri: string;
  oidcScopes: string;
  hostSsoUsernames: string[];
  sessionSecret: string;
  sessionCookieName: string;
  sessionTtlSeconds: number;
  databasePath: string;
  mediaUploadDir: string;
  maxPhotoSizeMb: number;
  maxAudioSizeMb: number;
  cosyVoiceEnabled: boolean;
  cosyVoiceBaseUrl: string;
  /** Bearer key for the gateway; empty reuses the language model's key on the same gateway. */
  cosyVoiceApiKey: string;
  cosyVoiceModel: string;
  cosyVoiceSpeakerZh: string;
  cosyVoiceSpeakerEn: string;
  cosyVoiceTimeoutMs: number;
  /** Gateway voices for languages CosyVoice cannot speak; "" leaves them to the browser. */
  ttsModelDe: string;
  ttsModelId: string;
  /** Spotify app credentials; empty leaves the "now playing" card off. */
  spotifyClientId: string;
  spotifyClientSecret: string;
  localLlmEnabled: boolean;
  localLlmBaseUrl: string;
  localLlmModel: string;
  /** Optional bearer token for a reverse proxy in front of the model host. Never log it. */
  localLlmApiKey: string;
  localLlmTimeoutMs: number;
}

const envSchema = z.object({
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  TRUST_PROXY: z.string().default("false"),
  APP_BASE_URL: z.string().url().default("http://127.0.0.1:3000"),
  PUBLIC_SERVER_URL: z.string().url().default("http://127.0.0.1:3000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  OIDC_ISSUER_URL: z.string().url().default("https://sso.example.com/tenants/master"),
  OIDC_CLIENT_ID: z.string().default("replace_me"),
  OIDC_CLIENT_SECRET: z.string().default("replace_me"),
  OIDC_REDIRECT_URI: z.string().url().default("http://127.0.0.1:3000/oidc/callback"),
  OIDC_POST_LOGOUT_REDIRECT_URI: z.string().url().default("http://127.0.0.1:3000/signed-out"),
  OIDC_SCOPES: z.string().default("openid profile email offline_access"),
  HOST_SSO_USERNAMES: z.string().default(""),
  SESSION_SECRET: z.string().default(""),
  SESSION_COOKIE_NAME: z.string().min(1).default("owo_party_session"),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2592000).default(604800),
  DATABASE_PATH: z.string().min(1).default("./data/runtime/party.db"),
  MEDIA_UPLOAD_DIR: z.string().min(1).default("./data/runtime/uploads"),
  MAX_PHOTO_SIZE_MB: z.coerce.number().int().min(1).max(50).default(10),
  MAX_AUDIO_SIZE_MB: z.coerce.number().int().min(1).max(90).default(30),
  COSYVOICE_ENABLED: z.string().default("false"),
  COSYVOICE_BASE_URL: z.string().url().default("http://127.0.0.1:8787"),
  COSYVOICE_API_KEY: z.string().default(""),
  COSYVOICE_MODEL: z.string().trim().min(1).default("CosyVoice-300M-SFT"),
  COSYVOICE_SPEAKER_ZH: z.string().default("中文女"),
  COSYVOICE_SPEAKER_EN: z.string().default("英文女"),
  COSYVOICE_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),
  TTS_MODEL_DE: z.string().default("piper:de_DE-thorsten-medium"),
  TTS_MODEL_ID: z.string().default("piper:id_ID-news_tts-medium"),
  SPOTIFY_CLIENT_ID: z.string().default(""),
  SPOTIFY_CLIENT_SECRET: z.string().default(""),
  LOCAL_LLM_ENABLED: z.string().default("false"),
  LOCAL_LLM_BASE_URL: z.string().url().default("http://127.0.0.1:8787"),
  LOCAL_LLM_MODEL: z.string().trim().min(1).default("qwen3.5-9b"),
  LOCAL_LLM_API_KEY: z.string().default(""),
  LOCAL_LLM_TIMEOUT_MS: z.coerce.number().int().min(500).max(120000).default(20000),
});

function parseBool(raw: string): boolean {
  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

/**
 * Load key=value pairs from .env without overwriting existing process.env values.
 */
export function loadDotEnvIfPresent(envFilePath = path.resolve(process.cwd(), ".env")): void {
  if (!fs.existsSync(envFilePath)) {
    return;
  }
  const content = fs.readFileSync(envFilePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function loadConfig(
  overrides?: Partial<AppConfig>,
  logger?: Logger,
  envSource: NodeJS.ProcessEnv = process.env
): AppConfig {
  const parsed = envSchema.parse(envSource);
  const rawSecret = parsed.SESSION_SECRET.trim();
  const isPlaceholder = !rawSecret || rawSecret.startsWith("replace_");

  let sessionSecret = rawSecret;
  if (isPlaceholder) {
    if (parsed.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET must be set to a >= 32 character secret in production.");
    }
    sessionSecret = randomBytes(32).toString("hex");
    logger?.warn("Using ephemeral SESSION_SECRET for non-production runtime.");
  } else if (rawSecret.length < 32) {
    if (parsed.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET must be at least 32 characters in production.");
    }
    logger?.warn("SESSION_SECRET is shorter than 32 characters.");
  }

  const base: AppConfig = {
    host: parsed.HOST,
    port: parsed.PORT,
    trustProxy: parseBool(parsed.TRUST_PROXY),
    appBaseUrl: parsed.APP_BASE_URL.replace(/\/+$/, ""),
    publicServerUrl: parsed.PUBLIC_SERVER_URL.replace(/\/+$/, ""),
    nodeEnv: parsed.NODE_ENV,
    oidcIssuerUrl: parsed.OIDC_ISSUER_URL.replace(/\/+$/, ""),
    oidcClientId: parsed.OIDC_CLIENT_ID,
    oidcClientSecret: parsed.OIDC_CLIENT_SECRET,
    oidcRedirectUri: parsed.OIDC_REDIRECT_URI,
    oidcPostLogoutRedirectUri: parsed.OIDC_POST_LOGOUT_REDIRECT_URI,
    oidcScopes: parsed.OIDC_SCOPES,
    hostSsoUsernames: parsed.HOST_SSO_USERNAMES.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    sessionSecret,
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    sessionTtlSeconds: parsed.SESSION_TTL_SECONDS,
    databasePath: parsed.DATABASE_PATH,
    mediaUploadDir: parsed.MEDIA_UPLOAD_DIR,
    maxPhotoSizeMb: parsed.MAX_PHOTO_SIZE_MB,
    maxAudioSizeMb: parsed.MAX_AUDIO_SIZE_MB,
    cosyVoiceEnabled: parseBool(parsed.COSYVOICE_ENABLED),
    cosyVoiceBaseUrl: parsed.COSYVOICE_BASE_URL.replace(/\/+$/, ""),
    cosyVoiceApiKey: parsed.COSYVOICE_API_KEY.trim(),
    cosyVoiceModel: parsed.COSYVOICE_MODEL,
    cosyVoiceSpeakerZh: parsed.COSYVOICE_SPEAKER_ZH.trim(),
    cosyVoiceSpeakerEn: parsed.COSYVOICE_SPEAKER_EN.trim(),
    cosyVoiceTimeoutMs: parsed.COSYVOICE_TIMEOUT_MS,
    ttsModelDe: parsed.TTS_MODEL_DE.trim(),
    ttsModelId: parsed.TTS_MODEL_ID.trim(),
    spotifyClientId: parsed.SPOTIFY_CLIENT_ID.trim(),
    spotifyClientSecret: parsed.SPOTIFY_CLIENT_SECRET.trim(),
    localLlmEnabled: parseBool(parsed.LOCAL_LLM_ENABLED),
    localLlmBaseUrl: parsed.LOCAL_LLM_BASE_URL.replace(/\/+$/, ""),
    localLlmModel: parsed.LOCAL_LLM_MODEL,
    localLlmApiKey: parsed.LOCAL_LLM_API_KEY.trim(),
    localLlmTimeoutMs: parsed.LOCAL_LLM_TIMEOUT_MS,
  };

  return { ...base, ...overrides };
}
