# Protos

- [x] Build clinical worklist, administrative list, and patient detail.
- [x] Implement FHIR proxy, cohort scoring, and single-resource workflows.
- [x] Test clinical rules and verify browser flows.
- [x] Connect and verify live synthetic FHIR server.
- [x] Fix invalid cohort cache recovery and verify the worklist and retry flow.
- [x] Apply A–G clinical classification, social context, forms, minimisation, proxy, and display fixes.
- [x] Run rule tests and live acceptance checks, including group counts and load timing.
- [x] Cache gender and birth date and show them on Assessment without a header request.
- [x] Merge overdue lab-order chips and separate 12-month overdue from 15-month clinical validity.
- [x] Prioritise clearly high last overdue values within group 4 and add the recheck chip.
- [x] Use singular “week” for a one-week clearance estimate.
- [x] Run focused rule tests and verify the affected screens.
- [x] Switch to the hypertension care-gap worklist (cohort, PDC, 5 groups, chips, measure tracker, assessment).
- [x] Correct dispense pagination and inclusive PDC, then rerun all live acceptance checks.
- [x] Add deterministic sorting and resource de-duplication to every paged cohort search, then rerun acceptance checks.
