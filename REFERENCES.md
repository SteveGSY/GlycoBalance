# References and advice sources

Pipsteady is guidance only, not a medical device or medical advice, and is
not endorsed by any organisation below. Check settings, ratios and doses
with your diabetes team. These references inform safety wording, limits and
engineering checks; they do not validate Pipsteady clinically.

## Regulation and clinical guidance
- MHRA, medical device software: https://www.gov.uk/government/publications/medical-device-standalone-software-including-apps
- NICE NG17, Type 1 diabetes in adults: https://www.nice.org.uk/guidance/ng17
- NICE NG18, Diabetes (type 1 and type 2) in children and young people: https://www.nice.org.uk/guidance/ng18
- NHS, low blood sugar (hypoglycaemia): https://www.nhs.uk/conditions/low-blood-sugar-hypoglycaemia/
- NHS, diabetic ketoacidosis: https://www.nhs.uk/conditions/diabetic-ketoacidosis/
- NHS 111: https://111.nhs.uk/

## Sensor accuracy
- Dexcom calibration / %20/20 guidance: https://www.dexcom.com/en-GB/faqs/calibration
- Dexcom G7 / ONE+ accuracy document: https://s3.us-west-2.amazonaws.com/dexcompdf/OUS+Specific+PDFs/MAT-4869_understanding_accuracy_with_your_dexcom_g7_and_dexcom_one_plus_cgm_system.pdf
  Sensor lag is about 4 minutes on average; compare with finger-prick when
  trend is steady. Stale, future-dated or untimed readings must not drive
  a dose suggestion (fail closed).

## Accessibility and security engineering
- WCAG 2.2 (aim AA: contrast, 44px+ targets where practical, focus visible,
  status not by colour alone): https://www.w3.org/TR/WCAG22/
- OWASP Application Security Verification Standard: https://owasp.org/www-project-application-security-verification-standard/
- OWASP Cheat Sheet Series (CSP, cryptography, storage): https://cheatsheetseries.owasp.org/

## Remembered advice
- Never give a confident insulin recommendation from stale, future-dated,
  incomplete or duplicated data.
- Ratios/suggestions are observations to discuss with the diabetes team;
  Pipsteady never changes ratios or dose maths by itself.
- Dexcom Share is unofficial and may break; finger-prick wins on mismatch
  or symptoms. Dexcom credential cloud sharing is opt-in, default off.
- Family sync is not instant: show freshness/sync state, merge by entry ID,
  retry on revision conflict, never silently overwrite newer records.
- Message checksum detects damage, not sender identity; preview before merge.
