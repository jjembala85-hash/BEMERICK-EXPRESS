// Default link-preview picture for every page that has no picture of its own
// (homepage, sections, about pages…). Stories keep their own branded card.
// Same look as the story cards (brand §5): Deep Lake, gold, Newsreader.
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "BX News: fast, verified news from Uganda";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const [serif, sans, mark] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/Newsreader-Bold.ttf")),
    readFile(join(process.cwd(), "assets/fonts/InstrumentSans-Bold.ttf")),
    readFile(join(process.cwd(), "public/bx-mark-reverse.svg"), "base64"),
  ]);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: "linear-gradient(135deg, #0E3B43 0%, #082A30 100%)" }}>
        <div style={{ position: "absolute", right: -120, top: -126, width: 96, height: 1008, background: "#D9A441", opacity: 0.18, transform: "rotate(28deg)" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 90px", width: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/svg+xml;base64,${mark}`} width={132} height={132} alt="" />
          <div style={{ display: "flex", marginTop: 40, fontFamily: "Newsreader", fontSize: 84, color: "#FFFFFF", lineHeight: 1.05 }}>BEMERICK EXPRESS</div>
          <div style={{ display: "flex", width: 160, height: 6, background: "#D9A441", marginTop: 28 }} />
          <div style={{ display: "flex", marginTop: 28, fontFamily: "Instrument Sans", fontSize: 38, color: "#E8EFEE" }}>
            Fast, verified news from Uganda · bemerickexpress.org
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: serif, weight: 700 },
        { name: "Instrument Sans", data: sans, weight: 700 },
      ],
    },
  );
}
