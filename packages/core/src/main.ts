import { initializeBrowser } from "./utils/browserUtils.ts";
import { searchAndFindVideo } from "./services/eventService.ts";

const config = {
  eventToSearch: "Albany - Syracuse",
  minimumVideoQuality: 720,
  headless: false,
};

const browser = await initializeBrowser(config.headless);
try {
  const context = await browser.newContext({ viewport: null });
  const { video } = await searchAndFindVideo(
    context,
    config.eventToSearch,
    config.minimumVideoQuality,
  );

  console.log("Playing video...");
  await video.evaluate((vid: HTMLVideoElement) => {
    void vid.play();
    vid.muted = false;
    void vid.requestFullscreen();
  });
} finally {
  await browser.close();
}
