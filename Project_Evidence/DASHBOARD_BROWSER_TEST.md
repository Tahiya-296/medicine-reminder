# Dashboard browser regression test

The dashboard was verified in Chromium against the Express application and a disposable MongoDB 8.2.6 instance. The browser registered a synthetic account, signed in, and created two separate medicines through the dashboard.

| Check | Observed result |
| --- | --- |
| Edit and save | Edit prefilled all four fields for the selected medicine. A valid change appeared on its card and persisted after reload. The second medicine retained its original schedule. |
| Update error | A reversed date range produced the failure message and left the entered values available for correction. |
| Delete and cancel | Cancelling kept the selected record and its pending edit. Confirming deletion removed that record, reset its edit form, and preserved the other medicine after reload. |
| Related workflows | The browser also observed a reminder popup, loaded its history, downloaded an iCalendar file, marked the other medicine as taken, and confirmed that logout protected the dashboard. |

The complete Jest run reported **2 suites passed, 27 tests passed, 0 failed**. The Playwright browser run reported **1 test passed, 0 failed**. Both commands exited with code 0. The browser test did not use any production account or production records.

To reproduce, install Chromium with `npx playwright install chromium` or set `BROWSER_EXECUTABLE_PATH` to an installed Chromium executable. Run `npm test` followed by `npm run test:browser` from the repository root.
