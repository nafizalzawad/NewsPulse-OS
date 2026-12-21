import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

export interface BrowserPoolOptions {
  /** Maximum concurrent BrowserContext renders (default: env MAX_CONCURRENT_RENDERS or 2). */
  maxConcurrentRenders?: number;
  /** Recycle underlying Chromium process after this many completed renders (default: 200). */
  recycleAfterRenders?: number;
  /** Recycle underlying Chromium process if Node RSS exceeds this many bytes (default: 1024 MB). */
  maxRssBytes?: number;
  /** Allowlisted HTTPS origins for licensed visual assets (e.g., Cloudflare R2 CDN). */
  allowedAssetOrigins?: string[];
  /** Device pixel scale factor for sharp Retina card output (default: 2.0). */
  deviceScaleFactor?: number;
  /** Default viewport dimensions for isolated contexts. */
  defaultViewport?: { width: number; height: number };
  /** Enable --no-sandbox only inside restricted containers (default: env RENDER_NO_SANDBOX === "1"). */
  noSandbox?: boolean;
}

export interface BrowserPoolStats {
  activeContexts: number;
  maxObservedActiveContexts: number;
  queuedRequests: number;
  completedRenders: number;
  rendersSinceRecycle: number;
  recycleCount: number;
  blockedRequests: number;
  rssMb: number;
  browserConnected: boolean;
}

export interface RenderContextHandle {
  context: BrowserContext;
  page: Page;
}

const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_RECYCLE_AFTER = 200;
const DEFAULT_MAX_RSS_BYTES = 1024 * 1024 * 1024; // 1024 MB
const DEFAULT_SCALE_FACTOR = 2.0;

function parseEnvOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return new URL(entry).origin;
      } catch {
        return entry;
      }
    });
}

/**
 * Shared headless Chromium pool enforcing:
 * - Single shared browser process with container-safe flags
 * - Strict semaphore concurrency cap (default MAX_CONCURRENT_RENDERS = 2)
 * - Isolated BrowserContext + Page per render (deviceScaleFactor: 2.0)
 * - Strict egress route guard blocking all non-allowlisted external hosts
 * - Graceful drain-and-recycle every 200 renders or when RSS > 1024 MB
 */
export class ChromiumBrowserPool {
  private readonly maxConcurrentRenders: number;
  private readonly recycleAfterRenders: number;
  private readonly maxRssBytes: number;
  private readonly allowedAssetOrigins: Set<string>;
  private readonly deviceScaleFactor: number;
  private readonly defaultViewport: { width: number; height: number };
  private readonly noSandbox: boolean;

  private browser: Browser | null = null;
  private launchPromise: Promise<Browser> | null = null;
  private recycling = false;
  private closed = false;

  private activeContexts = 0;
  private maxObservedActiveContexts = 0;
  private completedRenders = 0;
  private rendersSinceRecycle = 0;
  private recycleCount = 0;
  private blockedRequests = 0;

  private readonly waitQueue: Array<() => void> = [];

  constructor(options: BrowserPoolOptions = {}) {
    const envMax = Number.parseInt(process.env["MAX_CONCURRENT_RENDERS"] ?? "", 10);
    this.maxConcurrentRenders = Math.max(
      1,
      options.maxConcurrentRenders ?? (Number.isFinite(envMax) ? envMax : DEFAULT_MAX_CONCURRENT),
    );
    this.recycleAfterRenders = Math.max(1, options.recycleAfterRenders ?? DEFAULT_RECYCLE_AFTER);
    this.maxRssBytes = Math.max(64 * 1024 * 1024, options.maxRssBytes ?? DEFAULT_MAX_RSS_BYTES);
    this.allowedAssetOrigins = new Set(
      options.allowedAssetOrigins ?? parseEnvOrigins(process.env["ALLOWED_ASSET_ORIGINS"]),
    );
    this.deviceScaleFactor = options.deviceScaleFactor ?? DEFAULT_SCALE_FACTOR;
    this.defaultViewport = options.defaultViewport ?? { width: 1080, height: 1350 };
    this.noSandbox = options.noSandbox ?? process.env["RENDER_NO_SANDBOX"] === "1";
  }

  public getStats(): BrowserPoolStats {
    return {
      activeContexts: this.activeContexts,
      maxObservedActiveContexts: this.maxObservedActiveContexts,
      queuedRequests: this.waitQueue.length,
      completedRenders: this.completedRenders,
      rendersSinceRecycle: this.rendersSinceRecycle,
      recycleCount: this.recycleCount,
      blockedRequests: this.blockedRequests,
      rssMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2)),
      browserConnected: this.browser?.isConnected() ?? false,
    };
  }

  public isRequestUrlAllowed(rawUrl: string): boolean {
    if (rawUrl.startsWith("about:") || rawUrl.startsWith("blob:")) {
      return true;
    }
    if (rawUrl.startsWith("data:")) {
      // Allow only inline raster/SVG images and fonts — never data:text/html.
      return /^data:(?:image\/(?:svg\+xml|png|jpeg|webp)|font\/(?:woff2|woff|ttf|otf))/i.test(
        rawUrl,
      );
    }
    // SECURITY: Block file:// everywhere EXCEPT strictly inside the bundled fonts directory (no traversal).
    if (rawUrl.toLowerCase().startsWith("file:")) {
      const normalized = rawUrl.replace(/\\/g, "/");
      if (normalized.includes("..") || /%2e/i.test(normalized)) {
        return false;
      }
      return normalized.startsWith("file:///usr/local/share/fonts/newspulse/");
    }
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return false;
      }
      // Block cloud metadata link-local IPs unconditionally.
      if (parsed.hostname === "169.254.169.254" || parsed.hostname === "metadata.google.internal") {
        return false;
      }
      if (
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "::1"
      ) {
        // Strictly allow local loopback ONLY for render-service static font/artifact paths.
        return parsed.pathname.startsWith("/fonts/") || parsed.pathname.startsWith("/artifacts/");
      }
      return this.allowedAssetOrigins.has(parsed.origin);
    } catch {
      return false;
    }
  }

  private async ensureBrowser(): Promise<Browser> {
    if (this.closed) {
      throw new Error("ChromiumBrowserPool is closed");
    }
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    if (this.launchPromise) {
      return this.launchPromise;
    }

    const args = ["--disable-dev-shm-usage", "--font-render-hinting=none", "--disable-gpu"];
    if (this.noSandbox) {
      args.push("--no-sandbox", "--disable-setuid-sandbox");
    }

    this.launchPromise = chromium
      .launch({
        headless: true,
        args,
      })
      .then((launched) => {
        this.browser = launched;
        this.launchPromise = null;
        return launched;
      })
      .catch((err: unknown) => {
        this.launchPromise = null;
        throw err;
      });

    return this.launchPromise;
  }

  private async acquireSlot(): Promise<void> {
    if (!this.recycling && this.activeContexts < this.maxConcurrentRenders) {
      this.activeContexts += 1;
      if (this.activeContexts > this.maxObservedActiveContexts) {
        this.maxObservedActiveContexts = this.activeContexts;
      }
      return;
    }

    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
  }

  private drainQueue(): void {
    while (
      !this.recycling &&
      this.activeContexts < this.maxConcurrentRenders &&
      this.waitQueue.length > 0
    ) {
      const next = this.waitQueue.shift();
      if (!next) continue;
      this.activeContexts += 1;
      if (this.activeContexts > this.maxObservedActiveContexts) {
        this.maxObservedActiveContexts = this.activeContexts;
      }
      next();
    }
  }

  private shouldRecycle(): boolean {
    if (this.rendersSinceRecycle >= this.recycleAfterRenders) return true;
    if (process.memoryUsage().rss > this.maxRssBytes) return true;
    return false;
  }

  private async recycleIfNeeded(): Promise<void> {
    if (this.recycling || !this.shouldRecycle()) {
      return;
    }
    this.recycling = true;
    try {
      // Wait only when this caller is the last active context draining out.
      if (this.activeContexts === 0) {
        const oldBrowser = this.browser;
        this.browser = null;
        this.rendersSinceRecycle = 0;
        this.recycleCount += 1;
        if (oldBrowser) {
          await oldBrowser.close();
        }
      }
    } finally {
      if (this.activeContexts === 0) {
        this.recycling = false;
        this.drainQueue();
      }
    }
  }

  /**
   * Execute a render callback inside a strictly isolated BrowserContext + Page.
   * Always closes the context in `finally` and enforces network egress allowlisting.
   */
  public async withContext<T>(fn: (handle: RenderContextHandle) => Promise<T>): Promise<T> {
    await this.acquireSlot();
    let context: BrowserContext | null = null;
    try {
      const browser = await this.ensureBrowser();
      context = await browser.newContext({
        viewport: this.defaultViewport,
        deviceScaleFactor: this.deviceScaleFactor,
        reducedMotion: "reduce",
      });

      await context.route("**/*", async (route) => {
        const reqUrl = route.request().url();
        if (this.isRequestUrlAllowed(reqUrl)) {
          await route.continue();
        } else {
          this.blockedRequests += 1;
          await route.abort("blockedbyclient");
        }
      });

      const page = await context.newPage();
      return await fn({ context, page });
    } finally {
      if (context) {
        try {
          await context.close();
        } catch {
          // Ensure semaphore release even if Chromium crashed mid-close.
        }
      }
      this.activeContexts = Math.max(0, this.activeContexts - 1);
      this.completedRenders += 1;
      this.rendersSinceRecycle += 1;

      if (this.activeContexts === 0 && (this.recycling || this.shouldRecycle())) {
        this.recycling = true;
        const oldBrowser = this.browser;
        this.browser = null;
        this.rendersSinceRecycle = 0;
        this.recycleCount += 1;
        try {
          if (oldBrowser) {
            await oldBrowser.close();
          }
        } finally {
          this.recycling = false;
          this.drainQueue();
        }
      } else if (!this.recycling) {
        this.drainQueue();
      }
    }
  }

  public async forceRecycleCheck(): Promise<void> {
    await this.recycleIfNeeded();
  }

  public async close(): Promise<void> {
    this.closed = true;
    const browserToClose = this.browser;
    this.browser = null;
    if (browserToClose) {
      await browserToClose.close();
    }
  }
}
