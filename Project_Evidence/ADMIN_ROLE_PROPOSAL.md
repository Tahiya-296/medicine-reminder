# Optional Admin Role Proposal

## Purpose

The proposed Admin role would give a designated administrator a read-only overview of how many users and medicine schedules are registered in the Medicine Reminder application.

## Proposed permissions

- View the total number of registered users.
- View the total number of medicine schedules.
- View a limited list of user accounts containing names and email addresses.

## Proposed routes

| Route | Purpose |
| --- | --- |
| `GET /admin` | Open the proposed Admin dashboard and view the totals for registered users and medicine schedules. |
| `GET /admin/users` | View the limited list of user accounts. |

## Access control

Express would check that the requester is signed in and has the Admin role before granting access to either route. Requests from ordinary users or visitors who are signed out would be denied.

## Security

The Admin dashboard and API responses must never expose passwords, password hashes, session records, or private medicine details. Medicine information would appear only as an overall count.

## Current implementation status

The application currently has no Admin role, Admin dashboard, or Admin API routes. The routes and permissions in this document are proposals only and have not been implemented or tested.
