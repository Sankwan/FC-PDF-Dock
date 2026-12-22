import { Link } from "wouter";
import { QrCode, CalendarDays, ArrowUpRight, ScanLine } from "lucide-react";
import ToolHeader from "@/components/ToolHeader";
import { useAuth } from "@/context/Auth";
const modules = [
  {
    href: "/qr-codes/static",
    title: "Static QR codes",
    description: "Turn text or a link into a QR image. Works on this device.",
    icon: QrCode,
  },
  {
    href: "/meetings",
    title: "Meeting registration",
    description:
      "Create a meeting, share its QR code and manage registrations.",
    icon: CalendarDays,
  },
  {
    href: "/qr-codes/dynamic",
    title: "Dynamic QR codes",
    description: "Keep one printed code and update its approved destination.",
    icon: ArrowUpRight,
  },
  {
    href: "/qr-codes/static#read-qr",
    title: "Read a QR code",
    description: "Choose an image and read its code locally.",
    icon: ScanLine,
  },
];
export default function QrCentre() {
  const { isDemo } = useAuth();
  return (
    <section className="min-h-[70vh] bg-background py-10">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <ToolHeader
          category="Official documents"
          title="QR Code Centre"
          description="Create and read QR images, organize departmental meetings and manage reusable links."
        />
        {isDemo && (
          <p className="mb-6 rounded-md border border-border p-4 text-sm">
            Demo access includes static QR generation and reading. Meetings and
            dynamic codes require a staff account with department permissions.
          </p>
        )}
        <div className="grid max-w-5xl gap-5 md:grid-cols-2">
          {modules.map(({ href, title, description, icon: Icon }) => (
            <Link
              key={title}
              href={href}
              className="group flex gap-4 rounded-xl border border-border bg-card p-6 hover:border-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            >
              <Icon className="mt-1 shrink-0 text-brand" size={24} />
              <div>
                <h2 className="text-lg font-semibold group-hover:underline">
                  {title}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {description}
                </p>
              </div>
            </Link>
          ))}
        </div>
        <p className="mt-6 max-w-3xl text-sm text-muted-foreground">
          Static codes and image reading stay on your device. Meetings,
          participant records, dynamic destinations and aggregate link visits
          are stored centrally and require an internet connection.
        </p>
      </div>
    </section>
  );
}
