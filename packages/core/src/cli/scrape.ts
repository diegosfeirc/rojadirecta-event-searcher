import { launchBrowser } from "../chromium/launchBrowser.ts";
import { ScraperError, StreamNotFoundError } from "../errors.ts";
import { watchEvent } from "../watchEvent.ts";

const config = {
  eventToSearch: "Albany - Syracuse",
  minimumVideoQuality: 720,
  headless: false,
};

const run = async () => {
  const browser = await launchBrowser({ headless: config.headless });
  try {
    // No fixed viewport, so the video follows the size of the window.
    const context = await browser.newContext({ viewport: null });
    await watchEvent(
      context,
      config.eventToSearch,
      config.minimumVideoQuality,
      {
        onAttempt: (index, total) =>
          console.log(`Trying link ${String(index)} of ${String(total)}...`),
        onPlaying: ({ fullscreen }) =>
          console.log(
            `Playing${fullscreen ? " in full screen" : ""}. Close the tab to exit.`,
          ),
      },
    );
  } finally {
    await browser.close();
  }
};

const reportFailure = (error: ScraperError) => {
  console.error(`${error.name}: ${error.message}`);
  if (error instanceof StreamNotFoundError) {
    for (const { url, reason } of error.attempts) {
      console.error(`  ${url}: ${reason}`);
    }
  }
};

try {
  await run();
} catch (error) {
  // Anything else is a bug and must keep its stack trace.
  if (!(error instanceof ScraperError)) throw error;
  reportFailure(error);
  process.exitCode = 1;
}
