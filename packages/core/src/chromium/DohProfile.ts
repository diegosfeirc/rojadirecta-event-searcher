import { rmSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * How long Chromium gets to end after it disconnects. Plenty: on a busy Linux
 * it takes about 0.2 seconds.
 */
const CHROMIUM_EXIT_MS = 1_000;

/**
 * A temporary Chromium profile that turns DNS over HTTPS on.
 *
 * Remove it only when Chromium has ended: until then it keeps writing, and
 * brings back a folder that was already removed. Whatever happens, it is
 * removed when the process exits, because Playwright only removes the profiles
 * that it creates itself.
 */
export class DohProfile {
  readonly directory: string;

  private constructor(directory: string) {
    this.directory = directory;
  }

  static async create(dohResolver: string): Promise<DohProfile> {
    const profile = new DohProfile(
      await mkdtemp(join(tmpdir(), "event-searcher-doh-")),
    );
    profile.removeAtExit();
    try {
      await writeLocalState(profile.directory, dohResolver);
    } catch (error) {
      profile.remove();
      throw error;
    }
    return profile;
  }

  /**
   * Leaves the removal as the last thing that the process does so far. Call it
   * again after the launch: Playwright kills Chromium in an exit listener of
   * its own, which must run first.
   */
  removeAtExit(): void {
    process.off("exit", this.remove);
    process.on("exit", this.remove);
  }

  /** For a browser that has just disconnected, which is a bit before it ends. */
  readonly removeOnceEnded = (): void => {
    // Without a reference, so it never holds the process: the exit covers it.
    setTimeout(this.remove, CHROMIUM_EXIT_MS).unref();
  };

  /** Never throws, and can be called any number of times. */
  readonly remove = (): void => {
    try {
      // Synchronous, because the `exit` event cannot wait for anything.
      rmSync(this.directory, { recursive: true, force: true, maxRetries: 3 });
      process.off("exit", this.remove);
    } catch {
      // A folder left in the temp directory is harmless, and failing here would
      // hide the real error or crash the process. The exit listener stays, so
      // the process tries again as it ends.
    }
  };
}

/**
 * Chromium has no launch flag for DNS over HTTPS (it ignores the ones that look
 * like it), but it reads the setting from the `Local State` file of the profile.
 * That file is internal to Chromium, so a Playwright upgrade can break this: the
 * DoH test in test/chromium/launchBrowser.test.ts is what warns about it.
 */
const writeLocalState = (directory: string, dohResolver: string) =>
  writeFile(
    join(directory, "Local State"),
    JSON.stringify({
      // `secure` never falls back to the DNS of the system.
      dns_over_https: { mode: "secure", templates: dohResolver },
    }),
  );
