import { chromium } from 'playwright';
import config from './config.js';

async function manualLogin() {
  console.log('[login] Launching Chromium in visible mode...');
  const context = await chromium.launchPersistentContext(config.userDataDir, {
    headless: false,
    viewport: { width: Math.max(config.koboWidth, 1280), height: Math.max(config.koboHeight, 900) },
    args: ['--no-sandbox']
  });

  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(config.targetUrl, { waitUntil: 'domcontentloaded' });

  console.log('\nComplete Google Auth/2FA in the browser window.');
  console.log('Once the dashboard is visible and stable, press Ctrl+C here.');

  const shutdown = async () => {
    await context.close().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

manualLogin().catch((error) => {
  console.error('[login] Failed to open browser', error);
  process.exit(1);
});
