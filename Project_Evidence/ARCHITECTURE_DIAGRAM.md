# Medicine Reminder Architecture

```mermaid
flowchart TB
    subgraph frontend["1. Client / Frontend"]
        browser["Web browser<br/>Registration and login pages<br/>Medicine dashboard and forms<br/>Browser-based reminder checks and popups"]
    end

    subgraph backend["2. Express API / Backend"]
        express["Express server<br/>Page and static asset delivery<br/>Registration and login<br/>Session authentication and CSRF protection<br/>Medicine validation, CRUD routes, and user ownership checks"]
    end

    subgraph database["3. MongoDB / Database"]
        users[("User records")]
        medicines[("Medicine records")]
        sessions[("Express session records")]
    end

    browser <-->|"HTTP requests and responses"| express
    express <-->|"Mongoose"| users
    express <-->|"Mongoose"| medicines
    express <-->|"connect-mongo"| sessions
```

## How the layers work together

1. **The browser** displays the pages and sends requests when someone signs in or manages a medicine. While the dashboard is open, its JavaScript checks the schedule against the browser's clock and shows a popup when a reminder is due.
2. **Express** serves the pages and styles, verifies the login session, and checks that users can access only their own medicine records. It validates medicine details for create and update requests. It also checks a session-linked CSRF token on medicine changes and logout to help prevent another website from submitting those requests on the user's behalf. CRUD means create, read, update, and delete.
3. **MongoDB** stores accounts, medicine schedules, and login sessions. Express uses Mongoose to read and write accounts and medicine schedules, and `connect-mongo` to store and retrieve sessions.
