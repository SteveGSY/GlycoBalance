# Security

- No Pipsteady server or account; data stays on the device unless optional family sync is on.
- Family sync is encrypted with the family passphrase before upload to the family's own
  Google Drive, using the restricted `drive.file` permission.
- Anyone with the shared sync file and the family passphrase can read what is in it,
  which can include the Dexcom login. Only invite people you trust and keep the passphrase private.
- Report security issues via GitHub Issues without posting passphrases, tokens or health data.
