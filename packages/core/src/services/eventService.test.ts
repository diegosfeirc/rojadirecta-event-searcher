import { afterEach, expect, test, vi } from "vitest";
import { searchAndFindVideo } from "./eventService.ts";

type Browser = Parameters<typeof searchAndFindVideo>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

test("rejects when the source page cannot be opened", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const browser = {
    newPage: () => Promise.reject(new Error("browser closed")),
  } as unknown as Browser;

  await expect(
    searchAndFindVideo(browser, "Albany - Syracuse", 720),
  ).rejects.toThrow("Failed to launch Rojadirecta page.");
});
