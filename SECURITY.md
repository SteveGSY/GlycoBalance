# Security

- No Pipsteady server or account; data stays on the device unless optional family sync is on.
- Family sync is encrypted with the family passphrase before upload to the family's own
  Google Drive, using the restricted `drive.file` permission.
- Anyone with the shared sync file and the family passphrase can read what is in it,
  which can include the Dexcom login. Only invite people you trust and keep the passphrase private.
- Report security issues via GitHub Issues without posting passphrases, tokens or health data.

- Dexcom login travels only inside the encrypted family sync file (owner's
  choice, warned in Sync): anyone with that file and the family passphrase
  could sign in to that Dexcom account. Only invite trusted people; change
  the Dexcom password if removing someone. Prefer an officially supported,
  scoped read-only Dexcom route if/when available.
- Encryption: AES-GCM-256 with PBKDF2-SHA256 (210,000 iterations), fresh
  salt/IV per upload; passphrase/key never stored in the cloud file.
- Roles today: family owner (invite/passphrase/Dexcom unlink) vs members;
  school/carer view is read-only and local. Full owner/parent/carer/child
  role permissions and device revocation remain future work.
