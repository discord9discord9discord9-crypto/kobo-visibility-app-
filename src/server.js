import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import basicAuth from 'basic-auth';
import sharp from 'sharp';
import { chromium } from 'playwright';
import config from './config.js';

let context;
let page;
let lastNavigation = 0;
let captureTimer;
let captureInFlight = false;
let lastCaptureStatus = {
  at: null,
  ok: false,
  error: null
};

const logger = new console.Console(process.stdout, process.stderr);

const requireAuth = (req, res, next) => {
  if (!config.basicAuthUser || !config.basicAuthPass) {
    return next();
  }

  const credentials = basicAuth(req);
  if (!credentials || credentials.name !== config.basicAuthUser || credentials.pass !== config.basicAuthPass) {
    res.set('WWW-Authenticate', 'Basic realm="Kobo Dashboard"');
    return res.status(401).send('Authentication required.');
  }

  return next();
};

async function launchBrowser() {
  if (context) {
    await context.close().catch(() => {});
    context = undefined;
    page = undefined;
  }

  logger.log('[browser] Launching persistent context');
  context = await chromium.launchPersistentContext(config.userDataDir, {
    headless: config.headless,
    viewport: { width: config.koboWidth, height: config.koboHeight },
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
  context.setDefaultTimeout(60000);
  context.on('close', () => {
    logger.warn('[browser] Context closed');
    context = undefined;
    page = undefined;
  });

  page = context.pages()[0] ?? await context.newPage();
  await page.setViewportSize({ width: config.koboWidth, height: config.koboHeight });
  await primePage(true);
}

async function ensurePage() {
  if (!context) {
    await launchBrowser();
  }
  if (!page || page.isClosed()) {
    page = context.pages()[0] ?? await context.newPage();
    await page.setViewportSize({ width: config.koboWidth, height: config.koboHeight });
  }
  return page;
}

async function primePage(forceReload = false) {
  const activePage = await ensurePage();
  const needsNavigation =
    forceReload || !activePage.url() || activePage.url() === 'about:blank' || Date.now() - lastNavigation > config.navigationRefreshMs;

  if (needsNavigation) {
    logger.log('[browser] Navigating to target URL');
    await activePage.goto(config.targetUrl, { waitUntil: 'networkidle', timeout: 90000 });
    lastNavigation = Date.now();
  }

  if (config.loginCheckSelector) {
    try {
      await activePage.waitForSelector(config.loginCheckSelector, { timeout: 15000 });
    } catch (error) {
      logger.warn('[auth] Login selector not found. Session may require manual refresh.');
      throw new Error('Login verification failed. Run "npm run login" to refresh the session.');
    }
  }

  return activePage;
}

function getCropSettings(metadata) {
  const safeTop = Math.max(0, Math.min(config.cropTop, metadata.height ?? config.koboHeight));
  const safeBottom = Math.max(0, Math.min(config.cropBottom, (metadata.height ?? config.koboHeight) - safeTop));
  const cropHeight = Math.max(1, (metadata.height ?? config.koboHeight) - safeTop - safeBottom);
  return { top: safeTop, bottom: safeBottom, cropHeight };
}

async function processScreenshot(buffer) {
  let pipeline = sharp(buffer);
  const metadata = await pipeline.metadata();
  const { top, cropHeight } = getCropSettings(metadata);

  if (top > 0 || config.cropBottom > 0) {
    pipeline = pipeline.extract({
      left: 0,
      top,
      width: metadata.width ?? config.koboWidth,
      height: cropHeight
    });
  }

  pipeline = pipeline
    .resize({
      width: config.koboWidth,
      height: config.koboHeight,
      fit: 'cover'
    })
    .grayscale();

  if (config.screenshotFormat === 'webp') {
    await pipeline.webp({ quality: config.webpQuality, effort: 4 }).toFile(config.outputPath);
  } else {
    await pipeline.png({ compressionLevel: 9 }).toFile(config.outputPath);
  }
}

async function captureOnce() {
  try {
    const activePage = await primePage();
    const raw = await activePage.screenshot({ fullPage: true, type: 'png' });
    await processScreenshot(raw);
    lastCaptureStatus = { at: new Date(), ok: true, error: null };
    logger.log('[capture] Saved latest screenshot');
  } catch (error) {
    lastCaptureStatus = { at: new Date(), ok: false, error: error.message };
    logger.error('[capture] Failed:', error.message);
    if (/login/i.test(error.message)) {
      logger.error('[capture] Re-run npm run login to refresh credentials.');
    }

    if (!context || /Target page, context or browser has been closed/i.test(error.message)) {
      await launchBrowser().catch((err) => logger.error('[browser] Relaunch failed', err));
    } else if (!/login/i.test(error.message)) {
      await primePage(true).catch((err) => logger.warn('[browser] Reload failed', err.message));
    }
  }
}

async function guardedCapture() {
  if (captureInFlight) return;
  captureInFlight = true;
  try {
    await captureOnce();
  } finally {
    captureInFlight = false;
  }
}

function startCaptureLoop() {
  captureTimer = setInterval(() => {
    void guardedCapture();
  }, config.screenshotIntervalMs);

  void guardedCapture();
}

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  next();
});
app.use(requireAuth);
app.get('/latest.png', (req, res) => {
  fs.access(config.outputPath, (err) => {
    if (err) {
      return res.status(503).send('Screenshot not ready yet.');
    }
    res.sendFile(path.resolve(config.outputPath));
  });
});
app.use(express.static(path.join(process.cwd(), 'public')));

app.get('/healthz', (req, res) => {
  res.json({
    browserReady: Boolean(context && page && !page.isClosed()),
    lastCapture: lastCaptureStatus.at,
    captureOk: lastCaptureStatus.ok,
    error: lastCaptureStatus.error,
    intervalMs: config.screenshotIntervalMs
  });
});

const server = app.listen(config.port, () => {
  logger.log(`[server] Listening on http://localhost:${config.port}`);
});

startCaptureLoop();

async function shutdown() {
  logger.log('[shutdown] Closing server...');
  clearInterval(captureTimer);
  await new Promise((resolve) => server.close(resolve));
  if (context) {
    await context.close().catch(() => {});
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
