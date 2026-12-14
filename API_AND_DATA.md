# Data models and API

| Model | Stored information |
| --- | --- |
| `User` | Name, email, and bcrypt password hash. |
| `Medicine` | Owner, medicine name, daily time, inclusive start and end dates, taken flag, and most recent taken date. |
| `ReminderEvent` | Owner, medicine ID, medicine name at the time of the event, scheduled local date and time, time zone, server trigger timestamp in UTC, and `triggered` status. The unique key is owner, medicine, scheduled date, and time. Previously logged events remain after a medicine is edited or deleted. |
| Session store | Sign-in sessions managed by `express-session` and stored in MongoDB by `connect-mongo`. |

| Request | Behavior |
| --- | --- |
| `POST /register`, `POST /login` | Register or sign in using the HTML form. |
| `GET /dashboard` | Show the dashboard to signed-in users. |
| `GET /csrf-token`, `POST /logout` | Obtain the session-linked write token or end the session. |
| `POST /addMedicine`, `GET /getMedicines` | Create or list the signed-in user's medicines. |
| `PUT /updateMedicine/:id`, `DELETE /deleteMedicine/:id` | Update or delete an owned medicine. |
| `PUT /takeMedicine/:id` | Save the latest taken date. The dashboard sends its time zone for the date calculation. |
| `POST /medicines/:id/reminder-events` | Record a due occurrence for an owned medicine. JSON contains `scheduledDate` (`YYYY-MM-DD`), `scheduledTime` (`HH:MM`), and `timeZone` (for example `Asia/Dhaka`). Returns `201` when created and `200` for an already-recorded occurrence. Stale or ineligible occurrences return `409`. |
| `GET /reminder-events` | Read up to 50 of the signed-in user's events. Use the response's `nextBefore` as the optional `before` parameter to retrieve the next page. |
| `GET /medicines/:id/calendar.ics` | Download an `.ics` file for one owned medicine. |

Signed-in write requests require the `X-CSRF-Token` header. The server obtains the owner from the session and validates the medicine and schedule against MongoDB. It uses its clock with the dashboard's time zone to determine whether the occurrence is due. It stores the browser's requested scheduled local time as a wall-clock time and records the server trigger time as an absolute UTC timestamp.

The dashboard checks when opened and every 30 seconds while running. With a successful API response, the app records the event before requesting the browser popup. A saved event represents a trigger; it does not establish that the popup was seen or a dose was taken. If saving temporarily fails after the dashboard has loaded the schedule, it can still show the popup and retry on a later eligible check. A recovered write records the time of that successful attempt. The dashboard does not check closed tabs or recover earlier missed days. A repeated local hour during a daylight saving time change shares one occurrence for that scheduled date and time.
