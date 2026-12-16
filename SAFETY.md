# Pipsteady safety notes

Pipsteady is guidance only. It is not a medical device or medical advice.
Always check every dose and agree ratios, targets and plans with your diabetes team.

- Dose maths uses the settings entered in the app; wrong settings give wrong suggestions.
- Insulin on board is a simple logged-insulin estimate based on the configured action time, not a measurement.
- Dexcom Share is an unofficial interface and may change or break. Readings can be stale;
  Pipsteady labels reading age and finger-prick readings take precedence.
- Family sync is not instant. Pipsteady shows last-sync / waiting-to-send status;
  another phone may have a newer dose.
- Notifications and reminders cannot be guaranteed by a web app.
- Child mode prompts involving a grown-up; it does not replace a care plan or supervision.
- Report a safety concern via GitHub Issues on this repository (do not post personal health data).
- Before wider public promotion, independent clinical/regulatory review (including UK MHRA
  medical-device status) is still needed. A disclaimer alone does not settle that question.

## Fail-closed principle
Pipsteady should never give a confident insulin recommendation from uncertain,
incomplete or potentially duplicated data. The calculation engine itself
(`doseSafetyGate` in `src/calc.js`) suppresses the recommendation when a
Dexcom-sourced glucose is stale (>15 min), future-dated or untimed, settings
are missing/implausible, inputs are non-numeric/out of range, or a logged dose
is future-dated (insulin on board uncertain). Family sync behind prompts a
check that nobody else has just dosed. Insulin on board is a linear-decay
estimate from logged doses and the configured action time — documented, not
measured; recorded doses are what was logged, not independently confirmed.
Clinician-reviewed reference test vectors are still needed before wider
promotion; unit tests alone do not prove clinical safety.

See [REFERENCES.md](REFERENCES.md) for MHRA/NICE/NHS/Dexcom/WCAG/OWASP sources.
