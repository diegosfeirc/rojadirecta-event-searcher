import { expect } from "vitest";
import { StreamTab } from "../../src/streams/StreamTab.ts";
import { GENEROUS_LIMIT_MS } from "../support/limits.ts";
import { videoPage } from "../support/pages.ts";
import { test } from "../support/siteTest.ts";

const LINK_A = "http://stream-a.test/live";
const LINK_B = "http://stream-b.test/live";

test("rejects a second attempt instead of returning the first video", async ({
  site,
}) => {
  site.serve(LINK_A, videoPage());
  site.serve(LINK_B, videoPage());
  const tab = await StreamTab.open(site.context, {
    minimumQuality: 720,
    referer: "http://www.rojadirecta.eu/",
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
  });
  await tab.findVideo(LINK_A);

  await expect(tab.findVideo(LINK_B)).rejects.toThrow("single attempt");
  expect(tab.page.url()).toBe(LINK_A);
});
