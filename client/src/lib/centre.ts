export interface RegistrationField {
  key: string;
  label: string;
  type: "text" | "select" | "email" | "tel";
  required: boolean;
  options: string[];
}
export interface Membership {
  department_id: string;
  name: string;
  role: string;
}
export interface Access {
  memberships: Membership[];
  departments: { id: string; name: string }[];
  identity: { email: string; firstName: string; lastName: string };
}
export interface Meeting {
  id: string;
  department_id: string;
  department: string;
  title: string;
  description: string;
  venue: string;
  starts_at: number;
  ends_at: number;
  opens_at: number;
  closes_at: number;
  audience: "staff" | "guests";
  mode: "registration" | "checkin";
  status: string;
  registration_state: string;
  fields: RegistrationField[];
  registration_url: string;
  requires_pin: boolean;
  privacy_notice: string;
  breakdowns?: Record<string, { label: string; count: number }[]>;
  registrations: number;
  verified_checkins: number;
  visits: number;
}
export interface DynamicCode {
  id: string;
  department_id: string;
  title: string;
  description: string;
  destination: string;
  short_url: string;
  slug: string;
  status: string;
  state: string;
  expires_at: number | null;
  visits: number;
  updated_at: number;
  creator: string;
}
export interface Registration {
  id: string;
  values: Record<string, string>;
  attendance: string;
  created_at: number;
  updated_at: number;
}
export interface RegistrationPage {
  meeting: Meeting;
  items: Registration[];
  limit: number;
  offset: number;
}
export async function centreFetch<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/centre" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers:
        body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(
      "Cannot reach QR Centre. Check your connection and try again.",
    );
  }
  const data = await response.json().catch(() => {
    throw new Error("QR Centre is unavailable on this server. Contact ICT.");
  });
  if (!response.ok) throw new Error(data.message || "The request failed.");
  return data;
}
export const accraTime = (stamp: number) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(stamp);
export const dateInput = (stamp: number) =>
  new Date(stamp).toISOString().slice(0, 16);
export const fromDateInput = (value: string) => Date.parse(value + ":00Z");
export const defaultFields: RegistrationField[] = [
  {
    key: "full_name",
    label: "Full name",
    type: "text",
    required: true,
    options: [],
  },
  {
    key: "department",
    label: "Department",
    type: "text",
    required: true,
    options: [],
  },
];
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
