/** HTML builders that imitate the markup of the real site and its streams. */

export interface FakeEvent {
  title: string;
  /** URLs of the stream links of the event. */
  links?: string[];
  /** Channel names listed in the event table. */
  channels?: string[];
}

const renderLinkRow = (name: string, href: string) => `
    <tr>
      <td>NO</td><td>${name}</td><td>en</td><td>Web</td><td>1000</td>
      <td><b><a rel="nofollow" href="${href}" target="_blank"><span class="es">Ver</span><span class="en">Watch</span></a></b></td>
    </tr>`;

const renderEvent = ({ title, links = [], channels = [] }: FakeEvent) => `
<span itemscope itemtype="http://schema.org/SportsEvent">
<div class="menutitle"><span class="t">15:00</span> <span class="es">Fútbol</span><span class="en">Football</span> (League): <b><span itemprop="name">${title}</span></b></div>
<span class="submenu"><table class="taboastreams"><tbody>
${channels.map((name) => renderLinkRow(name, "https://channel.test/")).join("")}
${links.map((href, index) => renderLinkRow(`stream ${String(index + 1)}`, href)).join("")}
</tbody></table></span>
</span>`;

export const eventListPage = (
  events: FakeEvent[],
  script = "",
) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>ROJADIRECTA</title></head>
<body>${events.map(renderEvent).join("")}<script>${script}</script></body></html>`;

export const htmlPage = (body = "", script = "") =>
  `<!DOCTYPE html><html><body>${body}<script>${script}</script></body></html>`;

/** Script that plays a canvas of the given height in every <video> of the page. */
const canvasStream = `
  const streamOfHeight = (height) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = height;
    const context = canvas.getContext("2d");
    let tick = 0;
    setInterval(() => {
      context.fillStyle = tick++ % 2 ? "red" : "blue";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }, 50);
    return canvas.captureStream(20);
  };
`;

export interface VideoOptions {
  height?: number;
  /** The stream switches to this height after `upgradeAfterMs`. */
  upgradeTo?: number;
  upgradeAfterMs?: number;
  /** Extra script, for example to open a popup. */
  script?: string;
}

export const videoPage = ({
  height = 720,
  upgradeTo,
  upgradeAfterMs = 300,
  script = "",
}: VideoOptions = {}) =>
  htmlPage(
    `<video id="video" muted></video>`,
    `${canvasStream}
    const video = document.getElementById("video");
    video.srcObject = streamOfHeight(${String(height)});
    ${
      upgradeTo === undefined
        ? ""
        : `setTimeout(() => { video.srcObject = streamOfHeight(${String(upgradeTo)}); }, ${String(upgradeAfterMs)});`
    }
    ${script}`,
  );

/**
 * A 480p video that becomes 720p only after `gateUrl` answers, so that a test
 * decides when the attempt may succeed.
 */
export const gatedVideoPage = (gateUrl: string, script = "") =>
  videoPage({
    height: 480,
    script: `
      fetch(${JSON.stringify(gateUrl)}).then(() => {
        video.srcObject = streamOfHeight(720);
      });
      ${script}`,
  });

/** A page with a video that is added to the document only after a delay. */
export const lateVideoPage = (delayMs: number) =>
  htmlPage(
    "",
    `${canvasStream}
    setTimeout(() => {
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = streamOfHeight(720);
      document.body.append(video);
    }, ${String(delayMs)});`,
  );

export const framePage = (src: string, delayMs = 0) =>
  htmlPage(
    "",
    `setTimeout(() => {
      const frame = document.createElement("iframe");
      frame.src = ${JSON.stringify(src)};
      document.body.append(frame);
    }, ${String(delayMs)});`,
  );

export const popupScript = (url: string, delayMs = 0) =>
  `setTimeout(() => window.open(${JSON.stringify(url)}), ${String(delayMs)});`;
