// 小考設定：兩種瀏覽器核心（Chrome 用的 chromium、Safari 用的 webkit）× 三種螢幕（手機、平板、電腦）。
// 在 GitHub 上會分別放到蘋果電腦（macOS）和 Windows 電腦各跑一次，再用 compare-layout.mjs 對照兩邊量到的版面。
import { defineConfig, devices } from '@playwright/test';

const SIZES = {
  phone:   { viewport: { width: 375, height: 812 },  isMobile: true,  hasTouch: true,  deviceScaleFactor: 2 },
  tablet:  { viewport: { width: 768, height: 1024 }, isMobile: true,  hasTouch: true,  deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
};
const BROWSERS = { chromium: devices['Desktop Chrome'], webkit: devices['Desktop Safari'] };

export default defineConfig({
  testDir: '.',
  testMatch: 'cards.spec.mjs',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:8790/sacred-tarot/', locale: 'zh-TW', timezoneId: 'Asia/Taipei' },
  webServer: { command: 'node serve.mjs', url: 'http://127.0.0.1:8790/sacred-tarot/', reuseExistingServer: !process.env.CI },
  projects: Object.entries(BROWSERS).flatMap(([b, dev]) =>
    Object.entries(SIZES).map(([s, size]) => ({
      name: `${b}-${s}`,
      use: { ...dev, ...size, browserName: b, userAgent: undefined },
    }))
  ),
});
