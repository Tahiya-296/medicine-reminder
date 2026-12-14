# Medicine Reminder System

## 👨‍💻 About the Developer

Name: Ishrat Jahan Tahiya 

Department: Computer Science and Engineering (CSE)  

Course: Web Programming Lab

---

# Project Overview

Medicine Reminder System is a web-based application that helps users remember to take their medicines on time. Users can create an account, add medicine schedules, edit or delete reminders, and mark medicines as taken.

The system aims to reduce missed doses and improve medication management through a simple and user-friendly interface.

---

# Why This Project?

Many people forget to take medicines at the correct time, especially elderly people and patients taking multiple medicines.

This project provides an easy solution by allowing users to manage their medicine schedules in one place.

---

# Features

## Current Features (MVP)

- User Registration
- User Login
- Secure Authentication
- Add Medicine Reminder
- Edit Reminder
- Delete Reminder
- View Reminder List
- Mark Medicine as Taken
- Persistent reminder-event history
- iCalendar export for a medicine schedule

## Run and submit the project

- [Deployment and usage guide](DEPLOYMENT_AND_USAGE.md)
- [Data models and API routes](API_AND_DATA.md)
- [Three-layer architecture](Project_Evidence/ARCHITECTURE_DIAGRAM.md) and [optional Admin proposal](Project_Evidence/ADMIN_ROLE_PROPOSAL.md)
- [Formal testing report](Project_Evidence/FINAL_TEST_REPORT.md) and [reminder accuracy observations](Project_Evidence/REMINDER_ACCURACY_TEST.md)
- [Advanced feature status](ADVANCED_FEATURE_STATUS.md)

## Run the tests

Run `npm test` for the Jest unit and API suite. To run the authenticated dashboard test, install Chromium with `npx playwright install chromium`, then run `npm run test:browser`. Both suites start isolated MongoDB instances. The browser test can also use an existing Chromium executable supplied through `BROWSER_EXECUTABLE_PATH`.

---

# Basic Workflow

User
↓
Register / Login
↓
Dashboard
↓
Add Medicine
↓
Store Data in MongoDB
↓
View / Edit / Delete Reminder

---

# Technologies Used

## Frontend
- HTML
- CSS
- JavaScript

## Backend
- Node.js
- Express.js

## Database
- MongoDB

## Version Control
- Git
- GitHub

---

# Project Structure

medicine-reminder/
│
├── public/
├── views/
├── models/
├── package.json
├── server.js
└── README.md

---

# Framework

- Express.js Framework
- MongoDB Database
- Express serves HTML pages and defines HTTP routes in `server.js`.

---

# Goal

To demonstrate medicine scheduling, authentication, CRUD operations, reminder logging, and database integration using Node.js, Express, and MongoDB.
