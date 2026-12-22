// HTTPS transport works on Railway plans where outbound SMTP is unavailable.
// Provider errors are intentionally reduced to fixed, non-secret diagnostics.
const failure = (code, message) => Object.assign(new Error(message), { code });
export function createResendMailer(mailConfig, { fetcher = fetch } = {}) {
  const check = () => {
    if (!mailConfig.resendApiKey?.trim()) throw failure('EAUTH', 'Set RESEND_API_KEY in the service environment.');
    if (!mailConfig.from || /[\r\n]/.test(mailConfig.from)) throw failure('EENVELOPE', 'Configure an authorized MAIL_FROM address.');
  };
  return {
    sent: [],
    // A sending-only key cannot list account resources. Never claim API-key
    // verification without a real send or broaden the key just for a check.
    verify: async () => { check(); return { configurationOnly: true }; },
    close: async () => {},
    send: async msg => {
      check();
      const to = typeof msg.to === 'string' ? msg.to.trim() : '';
      if (!to || /[\s,<>\r\n]/.test(to)) throw failure('EENVELOPE', 'Send each notification to one valid recipient.');
      if (mailConfig.testRecipient && to.toLowerCase() !== mailConfig.testRecipient.toLowerCase()) throw failure('EENVELOPE', 'Test email is restricted to the configured test inbox.');
      let response;
      try {
        response = await fetcher('https://api.resend.com/emails', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
          headers: { Authorization: `Bearer ${mailConfig.resendApiKey}`, 'Content-Type': 'application/json', ...(msg.idempotencyKey ? { 'Idempotency-Key': msg.idempotencyKey } : {}) },
          body: JSON.stringify({ from: mailConfig.from, to: [to], subject: msg.subject, ...(msg.text ? { text: msg.text } : {}), ...(msg.html ? { html: msg.html } : {}) }),
        });
      } catch { throw failure('ECONNECTION', 'The email service could not be reached. Try again later.'); }
      // Never put the provider response body, auth header, message or key in logs.
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.id) {
        if ([401, 403].includes(response.status)) throw failure('EAUTH', 'The email service refused the key, sender or test recipient. Check the Resend account settings.');
        if (response.status === 429) throw failure('ERATELIMIT', 'The email service limit was reached. Delivery will need to retry.');
        throw failure('EMESSAGE', 'The email service did not accept the message.');
      }
      return { messageId: body.id, provider: 'resend', accepted: [to], rejected: [] };
    },
  };
}
