import {
  centreFetch,
  accraTime,
  saveBlob,
  type RegistrationPage,
} from "./centre";
import { toCsv, writeXlsx } from "./xlsx";
export const safeCell = (value: string) =>
  /^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
export async function exportMeeting(
  id: string,
  format: "csv" | "xlsx" | "pdf",
  filters = new URLSearchParams(),
) {
  const { meeting, items } = await centreFetch<RegistrationPage>(
    `/meetings/${id}/export?${filters}`,
  );
  const metadata = [
    ["Meeting", meeting.title],
    ["Department", meeting.department],
    ["Venue", meeting.venue],
    ["Starts (Africa/Accra)", accraTime(meeting.starts_at)],
    ["Ends (Africa/Accra)", accraTime(meeting.ends_at)],
    ["Report generated (Africa/Accra)", accraTime(Date.now())],
    ["Recording mode", meeting.mode],
    [
      "Filters",
      [
        filters.get("search") ? "Search: " + filters.get("search") : "",
        filters.get("attendance")
          ? "Attendance: " + filters.get("attendance")
          : "",
      ]
        .filter(Boolean)
        .join("; ") || "All registrations",
    ],
  ];
  const table = [
    [
      ...meeting.fields.map((f) => f.label),
      "Submitted (Africa/Accra)",
      "Attendance",
    ],
    ...items.map((r) => [
      ...meeting.fields.map((f) => r.values[f.key] || ""),
      accraTime(r.created_at),
      r.attendance,
    ]),
  ];
  const rows = [...metadata, [], ...table].map((row) => row.map(safeCell));
  if (format === "csv") {
    saveBlob(
      new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }),
      "meeting-report.csv",
    );
    return;
  }
  if (format === "xlsx") {
    saveBlob(
      await writeXlsx([
        { name: "Meeting", rows: metadata.map((r) => r.map(safeCell)) },
        {
          name: "Registrations",
          rows: table.map((r) => r.map(safeCell)),
          boldFirstRow: true,
        },
      ]),
      "meeting-report.xlsx",
    );
    return;
  }
  // Rasterize table text with the app font to preserve Unicode names. The
  // PDF is generated locally from an authorized, freshly fetched response.
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const { brand } = await import("@/brand");
  const doc = await PDFDocument.create();
  const logo = await doc.embedPng(
      await (await fetch(brand.logo)).arrayBuffer(),
    ),
    font = await doc.embedFont(StandardFonts.Helvetica);
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d")!;
  let page = doc.addPage([842, 595]),
    y = 500,
    pageNo = 1;
  let activeHeadings: string[] | null = null;
  async function drawRow(cells: string[], widths: number[], bold = false) {
    ctx.font = `${bold ? "bold " : ""}24px "Public Sans Variable",sans-serif`;
    const wrapped = cells.map((value, i) => {
      const lines: string[] = [];
      let line = "";
      for (const char of value.replace(/\s+/g, " ")) {
        if (
          char === "\n" ||
          ctx.measureText(line + char).width > widths[i] * 2 - 24
        ) {
          lines.push(line);
          line = char === "\n" ? "" : char;
        } else line += char;
      }
      lines.push(line);
      return lines;
    });
    const height = Math.max(...wrapped.map((v) => v.length)) * 16 + 14;
    if (y - height < 45) {
      footer();
      page = doc.addPage([842, 595]);
      pageNo++;
      header();
      y = 500;
      if (activeHeadings && !bold) await drawRow(activeHeadings, widths, true);
    }
    canvas.width = 1524;
    canvas.height = Math.ceil(height * 2);
    ctx.fillStyle = bold ? "#eaf1e8" : "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${bold ? "bold " : ""}24px "Public Sans Variable",sans-serif`;
    ctx.fillStyle = "#163322";
    let x = 0;
    wrapped.forEach((lines, i) => {
      lines.forEach((line, j) => ctx.fillText(line, x + 12, 28 + j * 32));
      x += widths[i] * 2;
    });
    ctx.strokeStyle = "#ccd5cc";
    ctx.beginPath();
    ctx.moveTo(0, canvas.height - 1);
    ctx.lineTo(canvas.width, canvas.height - 1);
    ctx.stroke();
    page.drawImage(await doc.embedPng(canvas.toDataURL()), {
      x: 40,
      y: y - height,
      width: 762,
      height,
    });
    y -= height;
  }
  function header() {
    page.drawImage(logo, { x: 40, y: 528, width: 70, height: 45 });
    page.drawText("FORESTRY COMMISSION | PDFDock", {
      x: 125,
      y: 550,
      size: 16,
      font,
    });
  }
  function footer() {
    page.drawText(`Meeting report | Page ${pageNo} | Africa/Accra`, {
      x: 40,
      y: 25,
      size: 9,
      font,
    });
  }
  header();
  for (const row of metadata) await drawRow([row.join(": ")], [762]);
  if (!items.length)
    await drawRow(["No registrations match this report."], [762]);
  // Split wide forms into column groups, retaining row number and timestamp
  // so every configured field is readable without dropping any responses.
  for (let group = 0; group < meeting.fields.length; group += 3) {
    if (items.length) {
      footer();
      page = doc.addPage([842, 595]);
      pageNo++;
      header();
      y = 500;
    }
    const selected = meeting.fields.slice(group, group + 3),
      widths = [
        38,
        ...selected.map(() => Math.floor(440 / selected.length)),
        174,
        110,
      ];
    const headings = [
      "No.",
      ...selected.map((f) => f.label),
      "Submitted (Accra)",
      "Attendance",
    ];
    activeHeadings = headings;
    await drawRow(headings, widths, true);
    for (let i = 0; i < items.length; i++) {
      // At most 500 characters per field; reserve sufficient space before
      // each row and repeat headings after a page break.
      if (y < 190) {
        footer();
        page = doc.addPage([842, 595]);
        pageNo++;
        header();
        y = 500;
        await drawRow(headings, widths, true);
      }
      await drawRow(
        [
          String(i + 1),
          ...selected.map((f) => items[i].values[f.key] || ""),
          accraTime(items[i].created_at),
          items[i].attendance,
        ],
        widths,
      );
    }
  }
  footer();
  saveBlob(
    new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], {
      type: "application/pdf",
    }),
    "meeting-report.pdf",
  );
}
