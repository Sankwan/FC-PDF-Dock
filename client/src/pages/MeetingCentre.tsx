import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import ToolHeader from "@/components/ToolHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/Auth";
import { CentreNav, ErrorNotice, QrCard } from "@/components/CentreShared";
import {
  centreFetch,
  accraTime,
  dateInput,
  fromDateInput,
  defaultFields,
  type Access,
  type Meeting,
  type RegistrationField,
  type RegistrationPage,
} from "@/lib/centre";
import { exportMeeting } from "@/lib/centreExports";
export default function MeetingCentre() {
  const { isDemo } = useAuth();
  const [, navigate] = useLocation();
  const [detail, params] = useRoute("/meetings/:id");
  const [location] = useLocation();
  const create = location === "/meetings/create",
    id = detail && !create ? params!.id : null;
  const [access, setAccess] = useState<Access | null>(null),
    [items, setItems] = useState<Meeting[]>([]),
    [meeting, setMeeting] = useState<Meeting | null>(null),
    [page, setPage] = useState<RegistrationPage | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [editing, setEditing] = useState(false),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [department, setDepartment] = useState(""),
    [date, setDate] = useState(""),
    [offset, setOffset] = useState(0),
    [listOffset, setListOffset] = useState(0),
    [attendance, setAttendance] = useState("");
  const [audit, setAudit] = useState<
    { actor: string; action: string; details: string; created_at: number }[]
  >([]);
  const load = useCallback(async () => {
    if (isDemo) {
      setLoading(false);
      return;
    }
    try {
      setError("");
      const a = await centreFetch<Access>("/access");
      setAccess(a);
      if (id) {
        const query = new URLSearchParams({
          offset: String(offset),
          search,
          attendance,
        });
        const [m, p, logs] = await Promise.all([
          centreFetch<Meeting>("/meetings/" + id),
          centreFetch<RegistrationPage>(
            `/meetings/${id}/registrations?${query}`,
          ),
          centreFetch<{ items: typeof audit }>(`/meetings/${id}/audit`),
        ]);
        setMeeting(m);
        setPage(p);
        setAudit(logs.items);
      } else if (!create)
        setItems(
          (
            await centreFetch<{ items: Meeting[] }>(
              `/meetings?${new URLSearchParams({ limit: "50", offset: String(listOffset), search, department, status, date })}`,
            )
          ).items,
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [
    id,
    create,
    isDemo,
    offset,
    search,
    attendance,
    listOffset,
    department,
    status,
    date,
  ]);
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 15000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    setLoading(true);
    setMeeting(null);
    setPage(null);
    setEditing(false);
    setOffset(0);
  }, [id, create]);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const canWrite = (dept: string) =>
    access?.memberships.some(
      (m) =>
        m.role === "ict_admin" ||
        (m.department_id === dept && m.role !== "member"),
    );
  const allowedDepartments =
    access?.departments.filter((d) => canWrite(d.id)) || [];
  return (
    <section className="min-h-[70vh] py-10">
      <div className="container mx-auto space-y-6 px-4 sm:px-6 lg:px-8">
        <ToolHeader
          category="QR Code Centre"
          title={
            create
              ? "Create a meeting"
              : meeting?.title || "Meeting registration"
          }
          description="Collect registrations and manage attendance in your department. All times are Africa/Accra (GMT)."
        />
        <CentreNav />
        <ErrorNotice message={error} />
        {isDemo ? (
          <div className="max-w-2xl space-y-3 rounded-xl border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">
              Meetings are available to authorized staff
            </h2>
            <p>
              Create a registration form, receive its permanent QR link, collect
              responses and export a departmental report. These records are
              stored centrally.
            </p>
            <p className="text-sm text-muted-foreground">
              Sign in with your staff account and ask ICT to assign your
              department permissions.
            </p>
          </div>
        ) : loading ? (
          <p role="status">Loading meetings…</p>
        ) : create || editing ? (
          <MeetingForm
            initial={editing ? meeting : null}
            departments={allowedDepartments}
            busy={busy}
            onCancel={() =>
              editing ? setEditing(false) : navigate("/meetings")
            }
            onSave={(body) =>
              act(async () => {
                const result = await centreFetch<Meeting>(
                  editing ? "/meetings/" + id : "/meetings",
                  editing ? "PATCH" : "POST",
                  body,
                );
                setEditing(false);
                navigate("/meetings/" + result.id);
              })
            }
          />
        ) : meeting ? (
          <>
            <div className="flex flex-wrap gap-3">
              <Link href="/meetings" className="centre-link">
                All meetings
              </Link>
              <Button variant="outline" disabled={busy} onClick={load}>
                Refresh
              </Button>
              {canWrite(meeting.department_id) && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy || meeting.status === "archived"}
                    onClick={() => setEditing(true)}
                  >
                    Edit meeting
                  </Button>
                  <Button
                    disabled={busy || meeting.status === "archived"}
                    onClick={() =>
                      act(async () => {
                        await centreFetch(
                          `/meetings/${id}/${meeting.status === "open" ? "close" : "reopen"}`,
                          "POST",
                          {},
                        );
                      })
                    }
                  >
                    {meeting.status === "open"
                      ? "Close registration"
                      : "Reopen registration"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || meeting.status === "archived"}
                    onClick={() =>
                      act(async () => {
                        await centreFetch(
                          `/meetings/${id}/archive`,
                          "POST",
                          {},
                        );
                      })
                    }
                  >
                    Archive
                  </Button>
                </>
              )}
            </div>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,26rem)]">
              <div className="space-y-5">
                <h2 className="text-xl font-semibold">Meeting details</h2>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {[
                    ["Department", meeting.department],
                    [
                      "Date & time",
                      accraTime(meeting.starts_at) +
                        " – " +
                        accraTime(meeting.ends_at),
                    ],
                    ["Venue", meeting.venue],
                    ["Registration", meeting.registration_state],
                    ["Opens", accraTime(meeting.opens_at)],
                    ["Closes", accraTime(meeting.closes_at)],
                    [
                      "Audience",
                      meeting.audience === "staff"
                        ? "Authenticated staff"
                        : "Guests allowed",
                    ],
                    [
                      "Recording mode",
                      meeting.mode === "checkin"
                        ? "Check-in"
                        : "Pre-registration",
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="mt-1 font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="whitespace-pre-wrap text-sm">
                  {meeting.description}
                </p>
                <div className="flex flex-wrap gap-6 border-y border-border py-4 text-sm">
                  <p>
                    <strong>{meeting.visits}</strong> recorded link visits
                  </p>
                  <p>
                    <strong>{meeting.registrations}</strong> registrations
                  </p>
                  <p>
                    <strong>{meeting.verified_checkins}</strong> verified
                    check-ins
                  </p>
                </div>
                {Object.entries(meeting.breakdowns || {}).map(([key, rows]) => (
                  <div key={key} className="text-sm">
                    <h3 className="font-semibold">Registrations by {key}</h3>
                    <ul>
                      {rows.map((r, i) => (
                        <li key={i}>
                          {r.label || "Not provided"}: {r.count}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <p className="text-sm text-muted-foreground">
                  A link visit is not a registration or proof of attendance.
                  Staff check-in verifies account identity; organizer
                  verification can confirm attendance. PINs do not prove
                  location.
                </p>
                <a
                  className="centre-link"
                  href={meeting.registration_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  View registration page
                </a>
              </div>
              <QrCard
                url={meeting.registration_url}
                title={meeting.title}
                details={accraTime(meeting.starts_at) + " · " + meeting.venue}
              />
            </div>
            <section className="space-y-4 border-t border-border pt-6">
              <h2 className="text-xl font-semibold">Registrations</h2>
              <div className="flex flex-wrap items-end gap-3">
                <label className="centre-label">
                  Search responses
                  <input
                    className="centre-input"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setOffset(0);
                    }}
                  />
                </label>
                <label className="centre-label">
                  Attendance
                  <select
                    className="centre-input"
                    value={attendance}
                    onChange={(e) => {
                      setAttendance(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">All statuses</option>
                    {["registered", "verified", "unverified"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {(["csv", "xlsx", "pdf"] as const).map((format) => (
                  <Button
                    key={format}
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      act(() =>
                        exportMeeting(
                          meeting.id,
                          format,
                          new URLSearchParams({ search, attendance }),
                        ),
                      )
                    }
                  >
                    Export {format.toUpperCase()}
                  </Button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="centre-table">
                  <caption className="sr-only">
                    Registration responses for {meeting.title}
                  </caption>
                  <thead>
                    <tr>
                      {meeting.fields.map((f) => (
                        <th key={f.key}>{f.label}</th>
                      ))}
                      <th>Submitted (Accra)</th>
                      <th>Status</th>
                      {canWrite(meeting.department_id) && <th>Correction</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {page?.items.map((r) => (
                      <tr key={r.id}>
                        {meeting.fields.map((f) => (
                          <td key={f.key}>{r.values[f.key]}</td>
                        ))}
                        <td>{accraTime(r.created_at)}</td>
                        <td>{r.attendance}</td>
                        {canWrite(meeting.department_id) && (
                          <td>
                            <Correction
                              busy={busy}
                              current={r.attendance}
                              onSave={(attendance, reason) =>
                                act(async () => {
                                  await centreFetch(
                                    `/meetings/${id}/registrations/${r.id}`,
                                    "PATCH",
                                    { attendance, reason },
                                  );
                                })
                              }
                            />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!page?.items.length && (
                <p className="text-sm text-muted-foreground">
                  No registrations match this view.
                </p>
              )}
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 50))}
                >
                  Previous responses
                </Button>
                <Button
                  variant="outline"
                  disabled={(page?.items.length || 0) < 50}
                  onClick={() => setOffset(offset + 50)}
                >
                  Next responses
                </Button>
              </div>
              <details>
                <summary className="cursor-pointer py-3 font-medium">
                  Audit history
                </summary>
                <ul className="space-y-2 text-sm">
                  {audit.map((log, i) => (
                    <li key={i}>
                      {accraTime(log.created_at)} · {log.actor} · {log.action}
                      <p className="break-words text-muted-foreground">
                        {log.details}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="centre-label">
                Search meetings
                <input
                  className="centre-input"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setListOffset(0);
                  }}
                />
              </label>
              <label className="centre-label">
                Status
                <select
                  className="centre-input"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setListOffset(0);
                  }}
                >
                  <option value="">All statuses</option>
                  {["open", "closed", "archived"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="centre-label">
                Department
                <select
                  className="centre-input"
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setListOffset(0);
                  }}
                >
                  <option value="">All permitted departments</option>
                  {access?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="centre-label">
                Meeting date (Accra)
                <input
                  className="centre-input"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setListOffset(0);
                  }}
                />
              </label>
              <Button variant="outline" onClick={load}>
                Refresh
              </Button>
              {allowedDepartments.length > 0 && (
                <Link href="/meetings/create" className="centre-primary">
                  Create meeting
                </Link>
              )}
            </div>
            {!access?.memberships.length && (
              <p>
                Your staff account has no department membership yet. Ask ICT to
                assign it.
              </p>
            )}
            <div className="divide-y divide-border">
              {items.map((m) => (
                <Link
                  key={m.id}
                  href={"/meetings/" + m.id}
                  className="flex flex-wrap justify-between gap-3 py-5 hover:text-brand"
                >
                  <div>
                    <h2 className="font-semibold underline underline-offset-4">
                      {m.title}
                    </h2>
                    <p className="mt-1 text-sm">
                      {m.department} · {accraTime(m.starts_at)} · {m.venue}
                    </p>
                  </div>
                  <span className="text-sm">
                    {m.registration_state} · {m.registrations} registrations
                  </span>
                </Link>
              ))}
            </div>
            {!items.length && (
              <p>
                {search || status || department || date
                  ? "No meetings match these filters. Try clearing a filter."
                  : "No meetings yet. Create a meeting to receive its registration link and QR code."}
              </p>
            )}
            <div className="flex gap-3">
              <Button
                variant="outline"
                disabled={!listOffset}
                onClick={() => setListOffset(Math.max(0, listOffset - 50))}
              >
                Previous meetings
              </Button>
              <Button
                variant="outline"
                disabled={items.length < 50}
                onClick={() => setListOffset(listOffset + 50)}
              >
                Next meetings
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
function Correction({
  busy,
  current,
  onSave,
}: {
  busy: boolean;
  current: string;
  onSave: (status: string, reason: string) => void;
}) {
  const [value, setValue] = useState(current),
    [reason, setReason] = useState("");
  return (
    <details>
      <summary className="cursor-pointer">Correct status</summary>
      <form
        className="min-w-52 space-y-2 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value, reason);
        }}
      >
        <label className="centre-label">
          New status
          <select
            className="centre-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          >
            {["registered", "verified", "unverified"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="centre-label">
          Reason
          <input
            className="centre-input"
            required
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Button disabled={busy}>Save correction</Button>
      </form>
    </details>
  );
}
function MeetingForm({
  initial,
  departments,
  busy,
  onSave,
  onCancel,
}: {
  initial: Meeting | null;
  departments: { id: string; name: string }[];
  busy: boolean;
  onSave: (v: unknown) => void;
  onCancel: () => void;
}) {
  const [schema, setSchema] = useState<RegistrationField[]>(
      initial?.fields || defaultFields,
    ),
    [audience, setAudience] = useState(initial?.audience || "staff");
  const locked = !!initial?.registrations;
  const patch = (i: number, v: Partial<RegistrationField>) =>
    setSchema((fields) => fields.map((f, n) => (n === i ? { ...f, ...v } : f)));
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const v: Record<string, unknown> = {
      department_id: form.get("department_id"),
      title: form.get("title"),
      venue: form.get("venue"),
      description: form.get("description"),
      audience,
      mode: form.get("mode"),
      fields: schema,
    };
    for (const k of ["starts_at", "ends_at", "opens_at", "closes_at"])
      v[k] = fromDateInput(String(form.get(k)));
    if (form.get("pin")) v.pin = form.get("pin");
    if (form.get("remove_pin")) v.pin = "";
    onSave(v);
  };
  return (
    <form
      className="max-w-4xl space-y-6 rounded-xl border border-border bg-card p-5 sm:p-7"
      onSubmit={submit}
    >
      <h2 className="text-xl font-semibold">
        {initial ? "Edit meeting" : "Meeting information"}
      </h2>
      <fieldset disabled={busy} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="centre-label">
            Meeting title
            <input
              name="title"
              className="centre-input"
              required
              maxLength={180}
              defaultValue={initial?.title}
            />
          </label>
          <label className="centre-label">
            Organizing department
            <select
              name="department_id"
              className="centre-input"
              required
              defaultValue={initial?.department_id}
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="centre-label">
            Venue
            <input
              className="centre-input"
              name="venue"
              required
              maxLength={250}
              defaultValue={initial?.venue}
            />
          </label>
          <label className="centre-label">
            Audience
            <select
              className="centre-input"
              value={audience}
              disabled={locked}
              onChange={(e) => setAudience(e.target.value as typeof audience)}
            >
              <option value="staff">Authenticated staff only</option>
              <option value="guests">Guests allowed</option>
            </select>
          </label>
          {[
            ["starts_at", "Meeting starts"],
            ["ends_at", "Meeting ends"],
            ["opens_at", "Registration opens"],
            ["closes_at", "Registration closes"],
          ].map(([key, label]) => (
            <label key={key} className="centre-label">
              {label} (Accra)
              <input
                className="centre-input"
                type="datetime-local"
                name={key}
                required
                defaultValue={
                  initial
                    ? dateInput(initial[key as keyof Meeting] as number)
                    : key === "opens_at"
                      ? dateInput(Date.now())
                      : undefined
                }
              />
            </label>
          ))}
          <label className="centre-label">
            Recording mode
            <select
              name="mode"
              className="centre-input"
              defaultValue={initial?.mode || "registration"}
              disabled={locked}
            >
              <option value="registration">Pre-registration</option>
              <option value="checkin">Check-in at meeting</option>
            </select>
            {locked && (
              <input type="hidden" name="mode" value={initial?.mode} />
            )}
          </label>
          <label className="centre-label">
            Venue PIN (optional; required for guest check-in)
            <input
              name="pin"
              className="centre-input"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              minLength={4}
              maxLength={8}
              autoComplete="off"
              placeholder={
                initial?.requires_pin
                  ? "Leave blank to keep current PIN"
                  : "4–8 digits"
              }
            />
          </label>
        </div>
        {initial?.requires_pin && (
          <label className="flex gap-2 text-sm">
            <input name="remove_pin" type="checkbox" />
            Remove current PIN
          </label>
        )}
        <label className="centre-label">
          Instructions (optional)
          <textarea
            name="description"
            className="centre-input"
            rows={3}
            maxLength={2000}
            defaultValue={initial?.description}
          />
        </label>
        <section className="space-y-4 border-t border-border pt-5">
          <h3 className="font-semibold">Registration fields</h3>
          <p className="text-sm text-muted-foreground">
            Contact details are optional and off by default. Staff identity is
            verified from their signed-in email. A manually entered staff ID is
            self-reported. Fields and recording mode lock after the first
            response.
          </p>
          <fieldset disabled={locked} className="space-y-4">
            {schema.map((f, i) => (
              <div
                key={f.key}
                className="grid items-end gap-3 border-b border-border pb-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <label className="centre-label">
                  Field label
                  <input
                    className="centre-input"
                    required
                    maxLength={80}
                    value={f.label}
                    onChange={(e) => patch(i, { label: e.target.value })}
                  />
                </label>
                <label className="centre-label">
                  Type
                  <select
                    className="centre-input"
                    value={f.type}
                    onChange={(e) =>
                      patch(i, {
                        type: e.target.value as RegistrationField["type"],
                        options: e.target.value === "select" ? [""] : [],
                      })
                    }
                  >
                    {["text", "select", "email", "tel"].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => patch(i, { required: e.target.checked })}
                  />
                  Required
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={i === 0}
                    aria-label={`Move ${f.label} up`}
                    onClick={() =>
                      setSchema((v) => {
                        const a = [...v];
                        [a[i - 1], a[i]] = [a[i], a[i - 1]];
                        return a;
                      })
                    }
                  >
                    Up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setSchema((v) => v.filter((_, n) => n !== i))
                    }
                  >
                    Remove
                  </Button>
                </div>
                {f.type === "select" && (
                  <label className="centre-label sm:col-span-2">
                    Options, one per line
                    <textarea
                      className="centre-input"
                      required
                      value={f.options.join("\n")}
                      onChange={(e) =>
                        patch(i, { options: e.target.value.split("\n") })
                      }
                    />
                  </label>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={schema.length >= 15}
                onClick={() =>
                  setSchema((v) => [
                    ...v,
                    {
                      key:
                        "field_" +
                        crypto.randomUUID().replace(/-/g, "").slice(0, 20),
                      label: "",
                      type: "text",
                      required: false,
                      options: [],
                    },
                  ])
                }
              >
                Add field
              </Button>
              {!schema.some((f) => f.key === "staff_id") &&
                audience === "staff" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setSchema((v) => [
                        ...v,
                        {
                          key: "staff_id",
                          label: "Staff ID (self-reported)",
                          type: "text",
                          required: true,
                          options: [],
                        },
                      ])
                    }
                  >
                    Add staff ID
                  </Button>
                )}
            </div>
          </fieldset>
        </section>
        <p className="text-sm text-muted-foreground">
          Publishing stores meeting and participant information centrally. Share
          only the registration link; participant records remain restricted to
          permitted staff.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button disabled={!departments.length || !schema.length}>
            {busy
              ? "Saving…"
              : initial
                ? "Save meeting"
                : "Publish meeting & create QR"}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
