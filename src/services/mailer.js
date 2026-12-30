const nodemailer = require('nodemailer');

const TIMEOUT_MS = 15000;

// Brevo's HTTPS API works on every Railway plan; outbound SMTP needs Railway Pro or above.
function createMailer(config, fetchImpl = fetch) {
  if (!config) return null;
  if (config.brevoApiKey) {
    return {
      async send({ to, subject, text }) {
        const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': config.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            sender: { email: config.from, name: 'SPP MA Darul Ihya' },
            to: [{ email: to }],
            subject,
            textContent: text,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`Email provider rejected the message (HTTP ${response.status})`);
      },
    };
  }

  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    requireTLS: config.smtp.requireTls && config.smtp.port !== 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
    connectionTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  return {
    async send({ to, subject, text }) {
      await transport.sendMail({ from: { address: config.from, name: 'SPP MA Darul Ihya' }, to, subject, text });
    },
  };
}

module.exports = { createMailer };
