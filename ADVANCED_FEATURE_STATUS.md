# Advanced feature status

| Feature | Status | What the application supports |
| --- | --- | --- |
| iCalendar export | Implemented | The medicine card downloads an authenticated, owner-only `.ics` file for one daily schedule. Automated cases cover the export route and file contents. The project owner previously reported a successful manual Google Calendar import, the expected recurrence, and an alarm shown as “When event starts.” A device notification has not been verified. |
| Email reminders | Not implemented | The app has no server-side email scheduler or delivery integration. |
| SMS notifications | Not implemented | The app has no SMS scheduler or delivery integration. |
| Mobile responsiveness | Partially implemented | The stylesheet includes a small-screen layout rule for medicine cards. A device and viewport test matrix is pending. |
| Admin dashboard | Proposed | The [Admin proposal](Project_Evidence/ADMIN_ROLE_PROPOSAL.md) records the optional read-only role, its restrictions, and its proposed routes. |
| Medicine history | Partially implemented | The app has persistent history for triggered reminders. The latest taken date is saved on each medicine. A per-dose record of taken or missed doses is pending. |
| Dark mode | Not implemented | The application has one theme. |
| Direct calendar sync or dispatch | Not implemented | The user imports the downloaded file into a calendar app. Exported events do not update automatically if the medicine schedule later changes. |
