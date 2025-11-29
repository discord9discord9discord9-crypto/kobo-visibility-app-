import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

const config = {
  targetUrl: process.env.TARGET_URL ?? 'https://example.com/dashboard',
  screenshotIntervalMs: num(process.env.SCREENSHOT_INTERVAL_MS, 5000),
  koboWidth: num(process.env.KOBO_WIDTH, 758),
  koboHeight: num(process.env.KOBO_HEIGHT, 1024),
  outputDir: process.env.OUTPUT_DIR ?? path.join(projectRoot, 'data'),
  outputFilename: process.env.OUTPUT_FILENAME ?? 'latest.png',
  screenshotFormat: (process.env.SCREENSHOT_FORMAT ?? 'png').toLowerCase(),
  webpQuality: num(process.env.WEBP_QUALITY, 60),
  userDataDir: process.env.USER_DATA_DIR ?? path.join(projectRoot, '.playwright-user'),
  loginCheckSelector: process.env.LOGIN_CHECK_SELECTOR,
  cropTop: num(process.env.CROP_TOP, 0),
  cropBottom: num(process.env.CROP_BOTTOM, 0),
  port: num(process.env.PORT, 3000),
  headless: process.env.HEADLESS !== 'false',
  basicAuthUser: process.env.BASIC_AUTH_USER,
  basicAuthPass: process.env.BASIC_AUTH_PASS,
  manualLoginTimeoutMs: num(process.env.MANUAL_LOGIN_TIMEOUT_MS, 10 * 60 * 1000),
  navigationRefreshMs: num(process.env.NAVIGATION_REFRESH_MS, 5 * 60 * 1000)
};

config.outputPath = path.join(config.outputDir, config.outputFilename);

ensureDir(config.outputDir);
ensureDir(config.userDataDir);

export default config;
