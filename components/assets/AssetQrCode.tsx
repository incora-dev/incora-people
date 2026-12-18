"use client";

import { createPortal } from "react-dom";
import { Download, Printer } from "lucide-react";
import qrcode from "qrcode-generator";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/Button";

/** Quiet zone around the code, in modules, as the QR standard asks. */
const MARGIN = 4;

/**
 * The link a QR label carries. Built on the asset id, which never changes, so
 * a printed label survives reassignment and a new asset code. Opening it goes
 * through sign-in and the usual visibility rules of /assets.
 */
export function assetLink(origin: string, assetId: number) {
  return `${origin}/assets?asset=${assetId}`;
}

function encode(text: string) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const cells: [number, number][] = [];
  for (let row = 0; row < count; row += 1)
    for (let column = 0; column < count; column += 1)
      if (code.isDark(row, column)) cells.push([column + MARGIN, row + MARGIN]);
  return { size: count + MARGIN * 2, cells };
}

export function AssetQrCode({
  assetId,
  assetTag,
  name,
}: {
  assetId: number;
  assetTag: string;
  name: string;
}) {
  const { t } = useI18n();
  // Rendered inside a dialog, which exists in the browser only.
  const { size, cells } = encode(assetLink(window.location.origin, assetId));
  const path = cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("");
  const image = (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`${t("QR code")} ${assetTag}`}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );

  function download() {
    const scale = 16;
    const label = 48;
    const canvas = document.createElement("canvas");
    canvas.width = size * scale;
    canvas.height = size * scale + label;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#000";
    for (const [x, y] of cells)
      context.fillRect(x * scale, y * scale, scale, scale);
    context.font = "600 32px sans-serif";
    context.textAlign = "center";
    context.fillText(assetTag, canvas.width / 2, size * scale + 16);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `asset-${assetTag}-qr.png`;
    link.click();
  }

  return (
    <section className="asset-qr">
      <h3>{t("QR code")}</h3>
      <div className="asset-qr-row">
        <div className="asset-qr-image">{image}</div>
        <div>
          <p>{t("Scan to open this asset. Sign-in is required.")}</p>
          <div className="asset-qr-actions">
            <Button type="button" variant="ghost" onClick={download}>
              <Download size={14} /> {t("Download")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => window.print()}
            >
              <Printer size={14} /> {t("Print")}
            </Button>
          </div>
        </div>
      </div>
      {/* The only thing on paper while the asset window is open. */}
      {createPortal(
        <div className="asset-qr-print">
          {image}
          <strong>{assetTag}</strong>
          <span>{name}</span>
        </div>,
        document.body,
      )}
    </section>
  );
}
