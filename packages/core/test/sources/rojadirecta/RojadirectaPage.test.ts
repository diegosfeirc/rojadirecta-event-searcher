import type { Browser } from "playwright";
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
import { RojadirectaPage } from "../../../src/sources/rojadirecta/RojadirectaPage.ts";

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

const openFrontPage = (html: string) => {
  site.serve(FRONT_PAGE, html);
  return RojadirectaPage.open(site.context);
};

const openEvents = (events: FakeEvent[]) =>
  openFrontPage(eventListPage(events));

test("uses only the links of the requested event, even if it is not the first", async () => {
  const frontPage = await openEvents([
    { title: "Other - Team", links: ["http://other.test/1"] },
    {
      title: "Albany - Syracuse",
      links: ["http://a.test/1", "http://a.test/2"],
    },
  ]);

  await expect(frontPage.findStreamUrls("Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
    "http://a.test/2",
  ]);
});

test("ignores an earlier event that has a channel with the requested name", async () => {
  const frontPage = await openEvents([
    {
      title: "Other - Team",
      channels: ["Albany - Syracuse"],
      links: ["http://other.test/1"],
    },
    { title: "Albany - Syracuse", links: ["http://a.test/1"] },
  ]);

  await expect(frontPage.findStreamUrls("Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
  ]);
});

test("returns each URL once and skips links that are not http(s)", async () => {
  const frontPage = await openEvents([
    {
      title: "Albany - Syracuse",
      links: ["http://a.test/1", "mailto:someone@a.test", "http://a.test/1"],
    },
  ]);

  await expect(frontPage.findStreamUrls("Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
  ]);
});

test("rejects with EventNotFoundError when no title matches", async () => {
  const frontPage = await openEvents([{ title: "Other - Team", links: [] }]);

  const failure = frontPage.findStreamUrls("Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(EventNotFoundError);
  await expect(failure).rejects.toMatchObject({
    eventName: "Albany - Syracuse",
  });
});

test("rejects with SourceUnavailableError when the page has no events", async () => {
  const frontPage = await openFrontPage(htmlPage("<p>Access denied</p>"));

  const failure = frontPage.findStreamUrls("Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(SourceUnavailableError);
  await expect(failure).rejects.toMatchObject({ url: FRONT_PAGE });
});
