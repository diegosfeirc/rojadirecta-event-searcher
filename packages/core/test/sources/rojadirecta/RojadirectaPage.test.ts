import type { Browser, Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import {
  EventNotFoundError,
  SourceUnavailableError,
} from "../../../src/errors.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "../../support/fakeSite.ts";
import {
  eventListPage,
  htmlPage,
  type FakeEvent,
} from "../../support/pages.ts";
import { getStreamUrls } from "../../../src/sources/rojadirecta/RojadirectaPage.ts";

const FRONT_PAGE = "http://www.rojadirecta.eu/";

let browser: Browser;
let site: FakeSite;

beforeAll(async () => {
  browser = await launchTestBrowser();
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  site = await openFakeSite(browser);
});
afterEach(async () => {
  await site.close();
});

const openFrontPage = async (html: string): Promise<Page> => {
  site.serve(FRONT_PAGE, html);
  const page = await site.context.newPage();
  await page.goto(FRONT_PAGE);
  return page;
};

const openEvents = (events: FakeEvent[]) =>
  openFrontPage(eventListPage(events));

test("uses only the links of the requested event, even if it is not the first", async () => {
  const page = await openEvents([
    { title: "Other - Team", links: ["http://other.test/1"] },
    {
      title: "Albany - Syracuse",
      links: ["http://a.test/1", "http://a.test/2"],
    },
  ]);

  await expect(getStreamUrls(page, "Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
    "http://a.test/2",
  ]);
});

test("ignores an earlier event that has a channel with the requested name", async () => {
  const page = await openEvents([
    {
      title: "Other - Team",
      channels: ["Albany - Syracuse"],
      links: ["http://other.test/1"],
    },
    { title: "Albany - Syracuse", links: ["http://a.test/1"] },
  ]);

  await expect(getStreamUrls(page, "Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
  ]);
});

test("returns each URL once and skips links that are not http(s)", async () => {
  const page = await openEvents([
    {
      title: "Albany - Syracuse",
      links: ["http://a.test/1", "mailto:someone@a.test", "http://a.test/1"],
    },
  ]);

  await expect(getStreamUrls(page, "Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
  ]);
});

test("rejects with EventNotFoundError when no title matches", async () => {
  const page = await openEvents([{ title: "Other - Team", links: [] }]);

  const failure = getStreamUrls(page, "Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(EventNotFoundError);
  await expect(failure).rejects.toMatchObject({
    eventName: "Albany - Syracuse",
  });
});

test("rejects with SourceUnavailableError when the page has no events", async () => {
  const page = await openFrontPage(htmlPage("<p>Access denied</p>"));

  const failure = getStreamUrls(page, "Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(SourceUnavailableError);
  await expect(failure).rejects.toMatchObject({ url: FRONT_PAGE });
});
