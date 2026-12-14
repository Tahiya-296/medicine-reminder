# Medicine Reminder — Deployment and Usage Guide

## 1. Project overview

Medicine Reminder is a web application for registering an account and managing medicines with a scheduled time and date range. A signed-in user can mark a medicine as taken, view persistent reminder-event history, and export a schedule to a calendar. The browser checks due schedules while the dashboard is open.

## 2. Technology stack

- **Runtime and server:** Node.js and Express 5
- **Database and models:** MongoDB with Mongoose 9
- **Authentication and sessions:** `bcrypt` password hashing, `express-session`, and `connect-mongo` session storage
- **Frontend:** HTML, CSS, and browser JavaScript
- **API and tests:** Express routes; Jest and Supertest tests

The pages are served as HTML files by Express. The dashboard uses browser JavaScript to call the medicine routes; there is no frontend framework or server-side template engine in the current implementation.

## 3. Live deployment and access

**Existing Render service:** [Medicine Reminder on Render](https://medicine-reminder-14q4.onrender.com)

Choose **Register** if you do not have an account, then sign in to reach the dashboard. The release is confirmed when the Render service reports the intended Git commit, the protected dashboard redirects visitors to sign in, and the history and calendar routes are present. Use the service's existing database connection and session secret.

For a Node service, use `npm ci --omit=dev` as the build command and `node server.js` as the start command. Supply `MONGO_URI` and `SESSION_SECRET` through the runtime environment and set `NODE_ENV=production` on Render. The app uses the assigned `PORT`, with 3000 as its local default.

For local use, run `npm ci`, supply a development MongoDB connection and session secret in your local environment, then run `node server.js` and open `http://localhost:3000`. Keep credentials outside version control.

## 4. User guide

### Register

1. Open the application and select **Register**.
2. Enter a name, email address, and password.
3. Submit the form. The application displays a registration-success message with a link to login.

### Log in

1. Open **Login** and enter the email address and password used at registration.
2. Submit the form. A successful login redirects to the dashboard.

### Use the dashboard

The dashboard contains a medicine form and a list of the signed-in user's medicines.

- **Add:** Enter a medicine name, reminder time, start date, and end date, then select **Add Medicine**. The server validates the fields, including the time format and date order.
- **View:** Added medicines appear under **Your Medicines**, with their time, date range, taken status, and action buttons.
- **Edit:** Select **Edit** on a medicine card. Its values are placed into the form; submit the form to save the update.
- **Delete:** Select **Delete** and confirm the browser prompt.
- **Mark as taken:** Select the taken control on the medicine card. The dashboard refreshes and displays the taken state for the current date.
- **Reminder history:** Open the history panel to see the scheduled time and recorded trigger time. Use **Load older reminders** when more entries are available.
- **Calendar export:** Use the medicine card's calendar button to download its `.ics` file. In Google Calendar on the web, import the file into the intended calendar. The project owner previously reported seeing the daily recurrence and an alert set to “When event starts.” Device notification delivery remains unverified.
- **Log out:** Select **Logout**. The server destroys the session and returns to the login page.

The dashboard sends a session CSRF token with its write requests. Medicine names are displayed as text in the browser.

## 5. MongoDB storage and user-specific access

User accounts, medicine records, and reminder events are stored in MongoDB through Mongoose models. Passwords are hashed with bcrypt before they are saved. Sessions are stored in MongoDB using `connect-mongo`. See the [data model and API reference](API_AND_DATA.md) for what each record contains.

When a medicine is created, the server assigns its `userId` from the authenticated session; the frontend does not choose the owner. Listing filters by that owner ID. Update, delete, and mark-as-taken operations match both the medicine ID and the authenticated owner ID. A user who does not own a medicine receives a not-found response for those operations. The schema requires an owner ID for newly saved medicine records.

## 6. Browser reminder behavior and limits

The dashboard checks on load and every 30 seconds. When a schedule is due and the medicine has not been marked taken that day, the dashboard asks the API to record the occurrence. The server validates the date and time using the dashboard's time zone. MongoDB reserves one record for each medicine, scheduled date, and time. On a successful first record, the dashboard opens the browser popup.

The browser must be open and running for the popup mechanism. Polling, network delay, and browser suspension can affect its timing. The current schedule has one time per day. The medicine's latest taken flag and date remain separate from the reminder-event history. See the [three manual timing observations](Project_Evidence/REMINDER_ACCURACY_TEST.md) and the [formal test report](Project_Evidence/FINAL_TEST_REPORT.md) for the scope of the timing evidence.

The current medicine model has one scheduled time and one taken flag/date per medicine. It does not represent multiple daily doses or a dose-by-dose history.

## 7. Screenshot evidence index

These descriptions are based on the supplied images themselves. Screenshots show captured interface states; they do not independently establish that a backend operation succeeded.

### `dashboard1.jpeg`

Shows the deployed `/dashboard` page with the empty medicine form: name, reminder time, start date, end date, and **Add Medicine** controls.

![Dashboard medicine entry form](<Project_Evidence/dashboard1.jpeg>)

### `dashboard2.jpeg`

Shows the lower dashboard with one **DDR 40** medicine card, its displayed time and date range, a green **Taken** indicator, **Edit** and **Delete** controls, and **Logout**.

![Dashboard medicine card and taken state](<Project_Evidence/dashboard2.jpeg>)

### `login.jpeg`

Shows the login page with an email value entered, the password masked, the **Login** button, and a link to register. The password itself is not visible in the image.

![Medicine Reminder login page](<Project_Evidence/login.jpeg>)

### `mark as taken.jpeg`

Shows two medicine cards, **DDR 40** and **Ridon**, both displaying a green check and **Taken**, along with their displayed schedule details and the edit, delete, and logout controls.

![Two medicine cards displaying taken status](<Project_Evidence/mark%20as%20taken.jpeg>)

### `Register.jpeg`

Shows the registration form with name and email values entered, a masked password field, the **Register** button, and a link to login. It shows the form state, not a registration-success response.

![Medicine Reminder registration page](<Project_Evidence/Register.jpeg>)

### `Web Reminder.jpeg`

Shows a browser alert titled **Medicine Reminder!** stating, “It is time to take Ridon.” The dashboard is visible behind the alert. This is evidence of the in-page browser alert mechanism, not a background notification.

![Browser reminder alert for Ridon](<Project_Evidence/Web%20Reminder.jpeg>)

## 8. Known limitations and verification notes

- The dashboard provides in-page reminders while running. See the [advanced feature status](ADVANCED_FEATURE_STATUS.md) for background delivery and other deferred features.
- Each medicine has one daily time and one most recent taken date. A reminder record tracks a trigger rather than a dose.
- The usage screenshots are historical captures of the existing workflow. Automated tests cover persistence, API outcomes, and the export independently.
