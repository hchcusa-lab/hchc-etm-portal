import type { File } from "@google-cloud/storage";
import type { Request, Response } from "express";
import { pipeline } from "node:stream/promises";

/** Called only after the route has authorized access to the private asset. */
export async function servePrivateMedia(
  req: Request,
  res: Response,
  file: Pick<File, "getMetadata" | "createReadStream">,
  asset: { fileName: string; mediaType: string },
): Promise<void> {
  const [metadata] = await file.getMetadata();
  // A disconnect during metadata lookup must not start a storage download.
  if (res.destroyed) return;
  const totalSize = Number(metadata.size);
  if (!Number.isSafeInteger(totalSize) || totalSize < 1) throw new Error("Stored Avatar asset has invalid size metadata");

  const safeName = asset.fileName.replace(/[\u0000-\u001f\u007f"\\]/g, "_").slice(0, 255);
  const disposition = asset.mediaType === "video/mp4" ? "inline" : "attachment";
  res.setHeader("Content-Type", asset.mediaType);
  res.setHeader("Content-Disposition", `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Accept-Ranges", "bytes");

  let range: { start: number; end: number } | undefined;
  const rangeHeader = req.get("range");
  if (rangeHeader) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    const start = match ? Number(match[1]) : Number.NaN;
    const requestedEnd = match?.[2] ? Number(match[2]) : totalSize - 1;
    const end = Math.min(requestedEnd, totalSize - 1);
    if (!match || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= totalSize) {
      res.setHeader("Content-Range", `bytes */${totalSize}`);
      res.sendStatus(416);
      return;
    }
    range = { start, end };
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
  }
  res.setHeader("Content-Length", range ? range.end - range.start + 1 : totalSize);

  // One fresh stream per response. pipeline destroys the storage stream when
  // the client disconnects; the pinned SDK patch propagates that to transport.
  const source = file.createReadStream(range);
  let clientDisconnected = false;
  const onClose = () => {
    clientDisconnected = !res.writableFinished && !source.destroyed;
  };
  res.once("close", onClose);
  try {
    await pipeline(source, res);
  } catch (error) {
    if (clientDisconnected && (error as NodeJS.ErrnoException).code === "ERR_STREAM_PREMATURE_CLOSE") return;
    throw error;
  } finally {
    res.off("close", onClose);
  }
}
