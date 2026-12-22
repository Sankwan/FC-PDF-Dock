import { useCallback, useEffect, useState } from "react";
import ToolHeader from "@/components/ToolHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/Auth";
import { CentreNav, ErrorNotice, QrCard } from "@/components/CentreShared";
import {
  centreFetch,
  accraTime,
  dateInput,
  fromDateInput,
  type Access,
  type DynamicCode,
} from "@/lib/centre";
interface History {
  actor: string;
  previous: string;
  destination: string;
  created_at: number;
}
export default function DynamicQr() {
  const { isDemo } = useAuth();
  const [access, setAccess] = useState<Access | null>(null),
    [items, setItems] = useState<DynamicCode[]>([]),
    [selected, setSelected] = useState<DynamicCode | null>(null),
    [history, setHistory] = useState<History[]>([]),
    [days, setDays] = useState<{ day: string; count: number }[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [form, setForm] = useState(false),
    [search, setSearch] = useState(""),
    [offset, setOffset] = useState(0);
  const load = useCallback(async () => {
    if (isDemo) {
      setLoading(false);
      return;
    }
    try {
      const [a, list] = await Promise.all([
        centreFetch<Access>("/access"),
        centreFetch<{ items: DynamicCode[] }>(
          `/qr-codes?${new URLSearchParams({ limit: "50", offset: String(offset), search })}`,
        ),
      ]);
      setAccess(a);
      setItems(list.items);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isDemo, offset, search]);
  useEffect(() => {
    load();
  }, [load]);
  const choose = async (row: DynamicCode) => {
    setSelected(row);
    setForm(false);
    setError("");
    try {
      const [h, a] = await Promise.all([
        centreFetch<{ items: History[] }>(`/qr-codes/${row.id}/history`),
        centreFetch<{ days: typeof days }>(`/qr-codes/${row.id}/analytics`),
      ]);
      setHistory(h.items);
      setDays(a.days);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const canWrite = (department: string) =>
    access?.memberships.some(
      (m) =>
        m.role === "ict_admin" ||
        (m.department_id === department && m.role !== "member"),
    );
  const departments = access?.departments.filter((d) => canWrite(d.id)) || [];
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      body: Record<string, unknown> = {
        title: f.get("title"),
        description: f.get("description"),
        destination: f.get("destination"),
        status: f.get("status"),
        expires_at: f.get("expires_at")
          ? fromDateInput(String(f.get("expires_at")))
          : null,
      };
    if (!selected) body.department_id = f.get("department_id");
    setBusy(true);
    setError("");
    try {
      const result = await centreFetch<DynamicCode>(
        "/qr-codes" + (selected ? "/" + selected.id : ""),
        selected ? "PATCH" : "POST",
        body,
      );
      await load();
      await choose(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="min-h-[70vh] py-10">
      <div className="container mx-auto space-y-6 px-4 sm:px-6 lg:px-8">
        <ToolHeader
          category="QR Code Centre"
          title="Dynamic QR codes"
          description="Keep a permanent QR link. Update its approved destination without reprinting."
        />
        <CentreNav />
        <ErrorNotice message={error} />
        {isDemo ? (
          <div className="max-w-2xl space-y-3 rounded-xl border border-border p-6">
            <h2 className="text-lg font-semibold">
              Reusable links for authorized staff
            </h2>
            <p>
              Create a stable QR link, edit its approved destination, review
              change history and see aggregate visits. These features require
              staff sign-in and department permissions.
            </p>
          </div>
        ) : loading ? (
          <p role="status">Loading dynamic codes…</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setSelected(null);
                  setForm(false);
                  load();
                }}
              >
                All codes / refresh
              </Button>
              {departments.length > 0 && (
                <Button
                  onClick={() => {
                    setSelected(null);
                    setForm(true);
                  }}
                >
                  Create dynamic code
                </Button>
              )}
            </div>
            {form ? (
              <form
                onSubmit={save}
                className="max-w-3xl space-y-5 rounded-xl border border-border bg-card p-6"
              >
                <h2 className="text-xl font-semibold">
                  {selected ? "Edit code" : "Create code"}
                </h2>
                <fieldset disabled={busy} className="space-y-4">
                  <label className="centre-label">
                    Title
                    <input
                      className="centre-input"
                      name="title"
                      required
                      maxLength={180}
                      defaultValue={selected?.title}
                    />
                  </label>
                  {!selected && (
                    <label className="centre-label">
                      Department
                      <select
                        name="department_id"
                        className="centre-input"
                        required
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="centre-label">
                    Destination URL
                    <input
                      className="centre-input"
                      name="destination"
                      required
                      maxLength={2048}
                      defaultValue={selected?.destination}
                      placeholder="Approved HTTPS URL or /guides"
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    ICT must approve external hosts before use. Destinations are
                    never fetched for previews. Describe destination changes
                    accurately on your signage.
                  </p>
                  <label className="centre-label">
                    Description (optional)
                    <textarea
                      className="centre-input"
                      name="description"
                      maxLength={2000}
                      defaultValue={selected?.description}
                    />
                  </label>
                  <label className="centre-label">
                    Expiry (Africa/Accra, optional)
                    <input
                      className="centre-input"
                      name="expires_at"
                      type="datetime-local"
                      defaultValue={
                        selected?.expires_at
                          ? dateInput(selected.expires_at)
                          : ""
                      }
                    />
                  </label>
                  <label className="centre-label">
                    Status
                    <select
                      className="centre-input"
                      name="status"
                      defaultValue={selected?.status || "active"}
                    >
                      <option value="active">Active</option>
                      <option value="disabled">Disabled</option>
                      {selected && (
                        <option value="archived">Archived permanently</option>
                      )}
                    </select>
                  </label>
                  <div className="flex gap-3">
                    <Button>{busy ? "Saving…" : "Save code"}</Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setForm(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </fieldset>
              </form>
            ) : selected ? (
              <>
                <div className="grid gap-8 lg:grid-cols-2">
                  <div className="space-y-5">
                    <h2 className="text-xl font-semibold">{selected.title}</h2>
                    <p>{selected.description}</p>
                    <dl className="space-y-3 text-sm">
                      {[
                        ["Destination", selected.destination],
                        ["Status", selected.state],
                        [
                          "Department",
                          access?.departments.find(
                            (d) => d.id === selected.department_id,
                          )?.name || selected.department_id,
                        ],
                        ["Owner", selected.creator],
                        ["Last updated", accraTime(selected.updated_at)],
                        ["Visits", String(selected.visits)],
                        [
                          "Expiry",
                          selected.expires_at
                            ? accraTime(selected.expires_at)
                            : "No expiry",
                        ],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="break-all font-medium">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {canWrite(selected.department_id) && (
                      <Button
                        disabled={selected.status === "archived"}
                        onClick={() => setForm(true)}
                      >
                        Edit destination & status
                      </Button>
                    )}
                    <p className="text-sm text-muted-foreground">
                      Visits may include repeated scans, automated previews and
                      bots. They are not unique people. HEAD requests do not
                      count.
                    </p>
                  </div>
                  <QrCard title={selected.title} url={selected.short_url} />
                </div>
                <section className="space-y-4">
                  <h2 className="text-xl font-semibold">
                    Daily visits (latest 90 recorded days)
                  </h2>
                  {days.length ? (
                    <div className="overflow-x-auto">
                      <table className="centre-table">
                        <thead>
                          <tr>
                            <th>Date (Accra)</th>
                            <th>Visits</th>
                          </tr>
                        </thead>
                        <tbody>
                          {days.map((d) => (
                            <tr key={d.day}>
                              <td>{d.day}</td>
                              <td>{d.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p>No visits recorded yet.</p>
                  )}
                  <h2 className="text-xl font-semibold">Destination history</h2>
                  {history.length ? (
                    <ul className="space-y-4">
                      {history.map((h, i) => (
                        <li
                          key={i}
                          className="break-all border-b border-border pb-3 text-sm"
                        >
                          <p>
                            {accraTime(h.created_at)} · {h.actor}
                          </p>
                          <p>From: {h.previous}</p>
                          <p>To: {h.destination}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No destination changes yet.</p>
                  )}
                </section>
              </>
            ) : (
              <>
                <label className="centre-label max-w-md">
                  Search codes
                  <input
                    className="centre-input"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setOffset(0);
                    }}
                  />
                </label>
                {!access?.memberships.length && (
                  <p>Ask ICT to assign your department permissions.</p>
                )}
                <div className="overflow-x-auto">
                  <table className="centre-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Department / owner</th>
                        <th>Destination</th>
                        <th>Status</th>
                        <th>Updated</th>
                        <th>Visits</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <button
                              className="centre-link text-left"
                              onClick={() => choose(row)}
                            >
                              {row.title}
                            </button>
                          </td>
                          <td>
                            {
                              access?.departments.find(
                                (d) => d.id === row.department_id,
                              )?.name
                            }
                            <br />
                            {row.creator}
                          </td>
                          <td className="max-w-xs break-all">
                            {row.destination}
                          </td>
                          <td>{row.state}</td>
                          <td>{accraTime(row.updated_at)}</td>
                          <td>{row.visits}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!items.length && (
                  <p>
                    {search
                      ? "No codes match this search. Try a different title."
                      : "No dynamic codes yet. Create one to get a permanent short link."}
                  </p>
                )}
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    disabled={!offset}
                    onClick={() => setOffset(Math.max(0, offset - 50))}
                  >
                    Previous codes
                  </Button>
                  <Button
                    variant="outline"
                    disabled={items.length < 50}
                    onClick={() => setOffset(offset + 50)}
                  >
                    Next codes
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
