import { useEffect, useState } from "react";
import { Link } from "wouter";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { saveBlob } from "@/lib/centre";
import { brand } from "@/brand";
export function CentreNav() {
  return (
    <nav
      aria-label="QR Code Centre"
      className="mb-8 flex flex-wrap gap-2 border-b border-border pb-4"
    >
      <Link className="centre-link" href="/qr-codes">
        QR Code Centre
      </Link>
      <Link className="centre-link" href="/qr-codes/static">
        Static codes & reader
      </Link>
      <Link className="centre-link" href="/meetings">
        Meetings
      </Link>
      <Link className="centre-link" href="/qr-codes/dynamic">
        Dynamic codes
      </Link>
    </nav>
  );
}
export function ErrorNotice({ message }: { message: string }) {
  return message ? (
    <p
      role="alert"
      className="rounded-md border border-destructive p-3 text-sm text-destructive"
    >
      {message}
    </p>
  ) : null;
}
export function QrCard({
  url,
  title,
  details = "",
}: {
  url: string;
  title: string;
  details?: string;
}) {
  const [preview, setPreview] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    setPreview("");
    QRCode.toDataURL(url, { width: 640, margin: 4, errorCorrectionLevel: "M" })
      .then((v) => {
        if (active) setPreview(v);
      })
      .catch(() => {
        if (active) setError("Could not generate this QR image.");
      });
    return () => {
      active = false;
    };
  }, [url]);
  const act = async (fn: () => Promise<void>) => {
    try {
      setError("");
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The action failed.");
    }
  };
  const download = async (type: "png" | "svg") => {
    const value =
      type === "svg"
        ? await QRCode.toString(url, { type: "svg", margin: 4 })
        : await QRCode.toDataURL(url, { width: 1000, margin: 4 });
    saveBlob(
      type === "svg"
        ? new Blob([value], { type: "image/svg+xml" })
        : await (await fetch(value)).blob(),
      `qr-code.${type}`,
    );
  };
  const printCard = async () => {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create(),
      font = await doc.embedFont(StandardFonts.Helvetica),
      bold = await doc.embedFont(StandardFonts.HelveticaBold),
      page = doc.addPage([595, 842]);
    // PDF-lib standard fonts do not cover all scripts; canvas uses the app font.
    const canvas = document.createElement("canvas");
    canvas.width = 1040;
    canvas.height = 180;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1040, 180);
    ctx.fillStyle = "#163322";
    ctx.font = 'bold 34px "Public Sans Variable",sans-serif';
    const lines = title.match(/.{1,45}(?:\s|$)|.{1,45}/g) || [title];
    lines
      .slice(0, 3)
      .forEach((line, i) => ctx.fillText(line.trim(), 0, 38 + i * 44, 1040));
    const heading = await doc.embedPng(canvas.toDataURL());
    page.drawImage(heading, { x: 40, y: 655, width: 515, height: 90 });
    page.drawText("FORESTRY COMMISSION | PDFDock", {
      x: 40,
      y: 795,
      size: 15,
      font: bold,
      color: rgb(0.08, 0.22, 0.13),
    });
    const logo = await doc.embedPng(
      await (await fetch(brand.logo)).arrayBuffer(),
    );
    page.drawImage(logo, { x: 470, y: 760, width: 75, height: 48 });
    page.drawText(details.replace(/[^\x20-\x7e]/g, " ").slice(0, 100), {
      x: 40,
      y: 635,
      size: 10,
      font,
    });
    page.drawImage(await doc.embedPng(preview), {
      x: 125,
      y: 275,
      width: 345,
      height: 345,
    });
    page.drawText("Scan this code or enter the link below.", {
      x: 110,
      y: 240,
      size: 14,
      font: bold,
    });
    for (let i = 0; i < url.length; i += 78)
      page.drawText(url.slice(i, i + 78), {
        x: 40,
        y: 200 - (i / 78) * 15,
        size: 10,
        font,
      });
    saveBlob(
      new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], {
        type: "application/pdf",
      }),
      "meeting-qr-card.pdf",
    );
  };
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">Share this QR code</h2>
      {preview ? (
        <img
          src={preview}
          alt={`QR code for ${title}`}
          className="mx-auto w-full max-w-64"
        />
      ) : (
        <p role="status">Creating QR image…</p>
      )}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="block break-all text-sm underline"
      >
        {url}
      </a>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            act(async () => {
              await navigator.clipboard.writeText(url);
              setNotice("Link copied.");
            })
          }
        >
          Copy link
        </Button>
        <Button
          variant="outline"
          disabled={!preview}
          onClick={() => act(() => download("png"))}
        >
          Download PNG
        </Button>
        <Button
          variant="outline"
          disabled={!preview}
          onClick={() => act(() => download("svg"))}
        >
          Download SVG
        </Button>
        <Button
          variant="outline"
          disabled={!preview}
          onClick={() => act(printCard)}
        >
          Print QR card (PDF)
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            act(async () => {
              if (navigator.share) await navigator.share({ title, url });
              else {
                await navigator.clipboard.writeText(url);
                setNotice("Link copied for sharing.");
              }
            })
          }
        >
          Share
        </Button>
      </div>
      <p role="status" className="text-sm">
        {notice}
      </p>
      <ErrorNotice message={error} />
    </div>
  );
}
