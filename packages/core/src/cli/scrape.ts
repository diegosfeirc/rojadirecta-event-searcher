import { launchBrowser } from "../chromium/launchBrowser.ts";
import { loadConfig, type Config } from "../config.ts";
import { ConfigError, ScraperError, StreamNotFoundError } from "../errors.ts";
import { watchEvent } from "../watchEvent.ts";

const USAGE =
  'Usage: pnpm --filter @event-searcher/core scrape "Albany - Syracuse"';

const run = async (config: Config, eventName: string) => {
  const browser = await launchBrowser({
    headless: config.headless,
    dohResolver: config.dohResolver,
  });
  try {
    // No fixed viewport, so the video follows the size of the window.
    const context = await browser.newContext({ viewport: null });
    await watchEvent(context, eventName, config.minimumQuality, {
      attemptTimeoutMs: config.linkTimeoutMs,
      playTimeoutMs: config.playTimeoutMs,
      onAttempt: (index, total) =>
        console.log(`Trying link ${String(index)} of ${String(total)}...`),
      onPlaying: ({ fullscreen }) =>
        console.log(
          `Playing${fullscreen ? " in full screen" : ""}. ${
            // Without a window there is no tab to close.
            config.headless ? "Press Ctrl+C to exit." : "Close the tab to exit."
          }`,
        ),
    });
  } finally {
    await browser.close();
  }
};

const reportFailure = (error: ScraperError) => {
  console.error(`${error.name}: ${error.message}`);
  if (error instanceof ConfigError) {
    for (const problem of error.problems) console.error(`  ${problem}`);
  }
  if (error instanceof StreamNotFoundError) {
    for (const { url, reason } of error.attempts) {
      console.error(`  ${url}: ${reason}`);
    }
  }
};

try {
  const config = loadConfig(process.env);
  // Joined, so the event also works without quotes. An empty one would match
  // the first event of the site.
  const eventName = process.argv.slice(2).join(" ").trim();
  if (eventName === "") {
    console.error(USAGE);
    process.exitCode = 1;
  } else {
    await run(config, eventName);
  }
} catch (error) {
  // Anything else is a bug and must keep its stack trace.
  if (!(error instanceof ScraperError)) throw error;
  reportFailure(error);
  process.exitCode = 1;
}
