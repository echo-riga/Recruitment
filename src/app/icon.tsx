import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default async function Icon() {
  const logo = await readFile(
    join(process.cwd(), "public/brand/rdfs.png"),
    "base64",
  );
  // The wordmark occupies the middle 55% of the transparent 3:1 canvas.
  return new ImageResponse(
    <div style={{ display: "flex", width: 64, height: 64, overflow: "hidden" }}>
      <img
        alt="RDFS"
        src={`data:image/png;base64,${logo}`}
        width={114}
        height={38}
        style={{ position: "absolute", left: -25, top: 11 }}
      />
    </div>,
    size,
  );
}
