import { expect } from "vitest";
import {
  EventNotFoundError,
  SourceUnavailableError,
} from "../../../src/errors.ts";
import { RojadirectaPage } from "../../../src/sources/rojadirecta/RojadirectaPage.ts";
import { FRONT_PAGE } from "../../support/eventFixtures.ts";
import type { FakeSite } from "../../support/fakeSite.ts";
import {
  eventListPage,
  htmlPage,
  type FakeEvent,
} from "../../support/pages.ts";
import { test } from "../../support/siteTest.ts";

const openFrontPage = (site: FakeSite, html: string) => {
  site.serve(FRONT_PAGE, html);
  return RojadirectaPage.open(site.context);
};

const openEvents = (site: FakeSite, events: FakeEvent[]) =>
  openFrontPage(site, eventListPage(events));

test("uses only the links of the requested event, even if it is not the first", async ({
  site,
}) => {
  const frontPage = await openEvents(site, [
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

test("ignores an earlier event that has a channel with the requested name", async ({
  site,
}) => {
  const frontPage = await openEvents(site, [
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

test("returns each URL once and skips links that are not http(s)", async ({
  site,
}) => {
  const frontPage = await openEvents(site, [
    {
      title: "Albany - Syracuse",
      links: ["http://a.test/1", "mailto:someone@a.test", "http://a.test/1"],
    },
  ]);

  await expect(frontPage.findStreamUrls("Albany - Syracuse")).resolves.toEqual([
    "http://a.test/1",
  ]);
});

test("rejects with EventNotFoundError when no title matches", async ({
  site,
}) => {
  const frontPage = await openEvents(site, [
    { title: "Other - Team", links: [] },
  ]);

  const failure = frontPage.findStreamUrls("Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(EventNotFoundError);
  await expect(failure).rejects.toMatchObject({
    eventName: "Albany - Syracuse",
  });
});

test("rejects with SourceUnavailableError when the page has no events", async ({
  site,
}) => {
  const frontPage = await openFrontPage(site, htmlPage("<p>Access denied</p>"));

  const failure = frontPage.findStreamUrls("Albany - Syracuse");

  await expect(failure).rejects.toBeInstanceOf(SourceUnavailableError);
  await expect(failure).rejects.toMatchObject({ url: FRONT_PAGE });
});
