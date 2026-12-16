# Pipsteady recovery codes (Stephen only)

A recovery code lets one stuck user set a new PIN, or start the
family-passphrase reset, without losing log or settings. It is
signed with Stephen's private key, bound to that phone's install
ID, expires, and works once only. Copying it to another phone or
reusing it fails. It never unlocks encrypted cloud data.

## When a user is stuck
1. Ask them to tap **Forgot PIN?** (or the passphrase reset) and
   read out the **install ID** shown on screen.
2. On your own computer, with your private key file:
   `node tools/make-recovery-code.mjs ~/pipsteady-recovery-private-key.json <install-id> pin-reset 48`
   (use `passphrase-reset` for a passphrase reset; last number is
   hours valid, default 48, max 168).
3. Send them only the printed code. They paste it in the app.

## Private key safety
- Keep `pipsteady-recovery-private-key.json` offline / in your
  password manager. Never commit it, email it, or put it in the app.
- Only the matching public key is in `src/recovery.js`.
- If the private key is ever lost or leaked, generate a new pair,
  replace the public key in `src/recovery.js`, and ship an update;
  old codes then stop working.
