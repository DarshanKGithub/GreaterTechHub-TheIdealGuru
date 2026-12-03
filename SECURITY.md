# Security

Account authentication uses Argon2id passwords, HttpOnly session cookies, short-lived access tokens, rotating refresh tokens, and CSRF verification. Changing a password or role invalidates earlier sessions through the account's authentication version. The API checks the account and session on protected requests and checks ownership on private resources.

An operator can provision a verified Super Admin for [first-time authenticator enrollment](README.md#authentication-and-roles). A short-lived challenge authorizes QR setup. The challenge contains an encrypted temporary secret. Confirmation consumes the challenge, encrypts the enrolled secret, records the last accepted TOTP counter and creates hashed, single-use recovery codes. Normal login challenges have no access to the enrollment QR or manual key. Enrollment and recovery usage create MFA audit records.

Support staff must authenticate with MFA. Ticket owners can view their own public conversations. Internal notes and staff assignments are returned only on the staff endpoints. The notification center scopes every read and update to the account owner.

Account settings lists active sessions and allows account owners to revoke another session. The API invalidates the revoked session's access and refresh credentials. Changing a password requires the current password and a fresh code from the authenticator when MFA is enabled. It invalidates all sessions.

The remaining commercial security work includes reauthentication for other sensitive actions, expanded audit review, incident and MFA reset procedures, guardian consent controls, and end-to-end verification of hosting, scanning and restore.
