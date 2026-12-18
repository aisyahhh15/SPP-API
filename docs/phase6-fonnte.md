# Fonnte Provider Integration

The user authorized the Fonnte integration on 2026-12-11. The device token is loaded from `FONNTE_API_TOKEN` in the local `.env`; `.env` is ignored by Git. The example environment file keeps this value blank. The token is never returned by an endpoint or included in logs.

## Endpoints

- `GET /api/v1/wa-provider/status` checks the Fonnte device profile and returns only provider name, connection state, and a boolean. It does not reveal the device number, quota, or token.
- `POST /api/v1/wa-messages/send` explicitly sends one rendered template message to the selected active student's parent number after checking that the selected invoice belongs to the student. It logs the attempt before calling Fonnte.
- `POST /api/v1/wa-messages/simulate` remains simulation-only and never calls Fonnte.
- `GET /api/v1/wa-messages` lists the persisted simulation/provider log statuses.

Fonnte's accepted send response means the message is in its queue. The application records `Antrean (Fonnte)` and does not label it delivered. A provider rejection is recorded as `Ditolak (Fonnte)`. A network timeout is recorded as `Status tidak diketahui (Fonnte)`; the response advises checking Fonnte's logs before retrying to avoid duplicates.

The backend does not send a test message automatically. To verify the device token, call the provider-status endpoint. A real message is sent only when the authenticated send endpoint is explicitly invoked.

Fonnte's send API uses `POST https://api.fonnte.com/send` with the raw device token in the `Authorization` header and `target`/`message` form fields. Its device profile uses `POST https://api.fonnte.com/device`; `countryCode=0` preserves the full international number already stored by this application. See [Fonnte Sending API](https://docs.fonnte.com/api-send-message/) and [Fonnte Device Profile API](https://docs.fonnte.com/api-device-profile/).
