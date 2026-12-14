# Formal testing report

On 15 December 2026 (Asia/Dhaka), `npm test -- --no-color` completed with **2 suites passed, 27 tests passed, 0 failed, and exit code 0**. Jest recorded 23.037 seconds. The run used Node.js 24.18.0 and an isolated MongoDB 8.2.6 instance launched by `mongodb-memory-server`. The first attempt could not find a cached binary, and a first-time download exceeded the Jest setup timeout. The recorded run used the ready binary and completed successfully.

The [actual Jest output](VERIFIED_JEST_OUTPUT.txt) identifies the tested version by the Git blob hashes of the application, tests, and dependency lockfile. The integration tests use Supertest with the Express app and a disposable database. The test suite does not connect to Render or its database.

| Group | Passed | Coverage |
| --- | ---: | --- |
| Existing HTTP API cases | 8 | Registration and password hashing, credential handling, session checks, logout, CSRF, CRUD, ownership, and older ownerless records. |
| iCalendar HTTP API cases | 9 | Owner-only download, private cache policy, attachment, event contents, date range, alarm, and invalid IDs. |
| Reminder history HTTP API cases | 5 | Authentication and CSRF, concurrent duplicate prevention, persistence across sessions, history isolation and cursor handling, stale or taken schedules, and deleted medicines. |
| Reminder unit cases | 5 | Due-time boundary, timezone and midnight handling, repeated hour at a clock change, taken-date suppression, and storage outcomes. |

Jest also reported Mongoose deprecation warnings for an existing update option. The warnings did not cause failures. The historical [eight-test result](Requirement-3-Jest-Test-Results.png) is retained as evidence of the earlier version.

## Reminder accuracy

The [original manual trials](REMINDER_ACCURACY_TEST.md) recorded approximate popup delays within **20, 15, and 20 seconds** with the dashboard open. They were observations of the earlier deployed browser popup. The unit tests now verify that a schedule is ineligible just before its scheduled minute and eligible at or after that minute, including across a change of local date. Those tests use controlled inputs and do not measure live network latency or a browser's actual popup time. No new manual trials were performed for this report.

## Calendar verification

The nine passing API cases cover the generated `.ics` response using synthetic medicine data. The project owner separately reported importing the file into Google Calendar, seeing the recurring event, and confirming the “When event starts” alarm setting. Actual device notification delivery remains unverified.
