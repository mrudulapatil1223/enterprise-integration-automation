import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { config } from '../config/environment';

await mkdir('docs/screenshots', { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(config.baseURL);
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  await page.screenshot({ path: 'docs/screenshots/sign-in.png' });
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill('demo-admin');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Connections' }).waitFor();
  await page.getByRole('button', { name: 'New connection' }).click();
  await page.getByRole('heading', { name: 'New connection' }).waitFor();
  await page.screenshot({ path: 'docs/screenshots/workspace.png' });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
} finally {
  await browser.close();
}
