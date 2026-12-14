# Medicine Reminder Architecture

```mermaid
flowchart TB
    subgraph frontend["1. Client / Frontend"]
        browser["Web browser<br/>Registration and login pages<br/>Medicine dashboard and forms<br/>Browser-based reminder checks and popups"]
    end

    subgraph backend["2. Express API / Backend"]
        express["Express server<br/>Pages, registration, and login<br/>Session authentication and CSRF protection<br/>Medicine CRUD, reminder history, and calendar export"]
    end

    subgraph database["3. MongoDB / Database"]
        users[("User records")]
        medicines[("Medicine records")]
        reminders[("Reminder event records")]
        sessions[("Express session records")]
    end

    browser <-->|"HTTP requests and responses"| express
    express <-->|"Mongoose"| users
    express <-->|"Mongoose"| medicines
    express <-->|"Mongoose"| reminders
    express <-->|"connect-mongo"| sessions
```

## How the layers work together

1. **The browser** displays the pages and sends requests when someone signs in or manages a medicine. While the dashboard is open, its JavaScript checks for due reminders, sends the scheduled date and browser time zone to Express, and shows the reminder popup. The history panel reads recorded events through Express.
2. **Express** serves the pages and styles, verifies the login session, and checks that users can access only their own medicine records. It validates medicine details for create and update requests. It also checks a session-linked CSRF token on medicine changes and logout to help prevent another website from submitting those requests on the user's behalf. CRUD means create, read, update, and delete.
3. **MongoDB** stores accounts, medicine schedules, reminder events, and login sessions. Express uses Mongoose for the application records and `connect-mongo` for sessions. A unique database index keeps one event per user, medicine, scheduled date, and scheduled time.
