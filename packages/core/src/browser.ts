export { initializeBrowser } from "./utils/browserUtils.ts";
export { searchAndFindVideo, watchEvent } from "./services/eventService.ts";
export {
  BrowserClosedError,
  BrowserLaunchError,
  EventNotFoundError,
  PlaybackError,
  ScraperError,
  SourceUnavailableError,
  StreamNotFoundError,
  type StreamAttempt,
} from "./errors.ts";
