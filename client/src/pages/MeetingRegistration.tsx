import { useEffect, useState, useRef } from "react";
import { useRoute } from "wouter";
import { brand, features } from "@/brand";
import { useAuth } from "@/context/Auth";
import AuthPage from "@/pages/Auth";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/CentreShared";
import { centreFetch, accraTime, type Meeting } from "@/lib/centre";
export default function MeetingRegistration() {
  const [, params] = useRoute("/register/:token"),
    token = params?.token || "";
  const { user, isDemo, status } = useAuth();
  const [meeting, setMeeting] = useState<Meeting | null>(null),
    [error, setError] = useState(""),
    [done, setDone] = useState(""),
    [busy, setBusy] = useState(false),
    [login, setLogin] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error && meeting) errorRef.current?.focus();
  }, [error, meeting]);
  const [submissionKey] = useState(() => {
    const key = "pdfdock.registration." + token;
    try {
      const previous = sessionStorage.getItem(key);
      if (previous) return previous;
      const value = crypto.randomUUID();
      sessionStorage.setItem(key, value);
      return value;
    } catch {
      return crypto.randomUUID();
    }
  });
  useEffect(() => {
    let active = true;
    centreFetch<Meeting>("/public/meetings/" + token)
      .then((m) => {
        if (active) setMeeting(m);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    // Visits are a separate best-effort POST, never an attendance count.
    centreFetch("/public/meetings/" + token + "/visit", "POST", {}).catch(
      () => {},
    );
    return () => {
      active = false;
    };
  }, [token]);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!meeting) return;
    const form = new FormData(e.currentTarget),
      values: Record<string, string> = {};
    meeting.fields.forEach(
      (f) => (values[f.key] = String(form.get(f.key) || "")),
    );
    setBusy(true);
    setError("");
    try {
      const result = await centreFetch<{ message: string }>(
        "/public/meetings/" + token + "/registrations",
        "POST",
        {
          values,
          pin: form.get("pin") || undefined,
          idempotency_key: submissionKey,
        },
      );
      setDone(result.message);
    } catch (e) {
      setError((e as Error).message);
      centreFetch<Meeting>("/public/meetings/" + token)
        .then(setMeeting)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  const officialStaff = user && !isDemo && user.email.endsWith("@" + features.staffEmailDomain);
  const staffRequired =
    meeting?.audience === "staff" &&
    (!officialStaff || status !== "signed-in");
  if (login && staffRequired)
    return (
      <>
        <div className="bg-brand p-3 text-center text-sm text-white">
          Sign in to return to this meeting registration.{" "}
          <button className="underline" onClick={() => setLogin(false)}>
            Back to meeting
          </button>
        </div>
        <AuthPage returnTo={"/register/" + token} staffOnly />
      </>
    );
  return (
    <div className="min-h-screen bg-background px-4 py-8 sm:py-12">
      <main className="mx-auto max-w-xl space-y-6">
        <header className="flex items-center gap-4 border-b border-border pb-5">
          <img
            src={brand.logo}
            alt="Forestry Commission"
            className="h-14 w-auto"
          />
          <p className="font-semibold">
            Forestry Commission
            <br />
            <span className="text-sm font-normal">
              PDFDock · Meeting registration
            </span>
          </p>
        </header>
        <ErrorNotice
          message={
            !meeting || meeting.registration_state !== "open" ? error : ""
          }
        />
        {!meeting && !error && <p role="status">Loading meeting…</p>}
        {meeting && (
          <>
            <div className="space-y-3">
              <h1 className="text-2xl font-bold">{meeting.title}</h1>
              <p className="font-medium text-brand">{meeting.department}</p>
              <p>
                {accraTime(meeting.starts_at)} – {accraTime(meeting.ends_at)}{" "}
                (Africa/Accra)
              </p>
              <p>{meeting.venue}</p>
              <p className="whitespace-pre-wrap text-sm">
                {meeting.description}
              </p>
              <p className="text-sm">
                Registration: <strong>{meeting.registration_state}</strong>
              </p>
            </div>
            {done ? (
              <div
                role="status"
                className="rounded-xl border border-brand bg-card p-6"
              >
                <h2 className="text-lg font-semibold">Submission confirmed</h2>
                <p className="mt-2">{done}</p>
              </div>
            ) : meeting.registration_state !== "open" ? (
              <p className="rounded-xl border border-border p-5">
                {meeting.registration_state === "not-yet-open"
                  ? `Registration opens ${accraTime(meeting.opens_at)} (Africa/Accra).`
                  : "Registration is closed. Contact the organizing department for assistance."}
              </p>
            ) : staffRequired ? (
              <div className="space-y-3 rounded-xl border border-border p-5">
                <p>This meeting requires your official staff account.</p>
                <Button onClick={() => setLogin(true)}>
                  Sign in to register
                </Button>
              </div>
            ) : (
              <form
                onSubmit={submit}
                className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-7"
              >
                <h2 className="text-lg font-semibold">
                  {meeting.mode === "checkin"
                    ? "Check in"
                    : "Register for this meeting"}
                </h2>
                {officialStaff && (
                  <p className="break-all text-sm">
                    Verified staff account: {user.email}
                  </p>
                )}
                <fieldset disabled={busy} className="space-y-4">
                  {meeting.fields.map((f) => (
                    <label key={f.key} className="centre-label">
                      {f.label}
                      {f.required ? " *" : " (optional)"}
                      {f.type === "select" ? (
                        <select
                          className="centre-input"
                          name={f.key}
                          required={f.required}
                          defaultValue=""
                        >
                          <option value="">Choose an option</option>
                          {f.options.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="centre-input"
                          name={f.key}
                          type={f.type}
                          maxLength={500}
                          required={f.required}
                          autoComplete={
                            f.key === "full_name"
                              ? "name"
                              : f.type === "email"
                                ? "email"
                                : f.type === "tel"
                                  ? "tel"
                                  : "off"
                          }
                          defaultValue={
                            user && !isDemo
                              ? f.type === "email"
                                ? user.email
                                : f.key === "full_name"
                                  ? `${user.firstName} ${user.lastName}`
                                  : ""
                              : ""
                          }
                        />
                      )}
                    </label>
                  ))}
                  {meeting.requires_pin && (
                    <label className="centre-label">
                      Venue PIN
                      <input
                        className="centre-input"
                        name="pin"
                        inputMode="numeric"
                        required
                        pattern="[0-9]{4,8}"
                        maxLength={8}
                        autoComplete="off"
                      />
                    </label>
                  )}
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {meeting.privacy_notice}
                  </p>
                  {meeting.audience === "guests" && (
                    <p className="text-xs text-muted-foreground">
                      Guest submissions prevent accidental repeats in this
                      browser session. A name alone does not establish unique
                      identity. Contact the organizer to correct a repeat
                      response.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {meeting.mode === "checkin"
                      ? "A signed-in account or venue PIN does not prove physical location. The organizer may verify attendance."
                      : "This records pre-registration, not physical attendance."}
                  </p>
                  <div
                    ref={errorRef}
                    tabIndex={-1}
                    className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ErrorNotice message={error} />
                  </div>
                  <Button className="w-full" disabled={busy}>
                    {busy
                      ? "Submitting…"
                      : meeting.mode === "checkin"
                        ? "Submit check-in"
                        : "Submit registration"}
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
