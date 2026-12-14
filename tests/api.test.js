const mongoose = require("mongoose");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { getLocalDateTime } = require("../reminders");

let mongoServer;
let app;
let sessionStore;
let User;
let Medicine;
let ReminderEvent;

const validMedicine = {
    medicineName: "Daily vitamin",
    medicineTime: "08:30",
    startDate: "2026-01-01",
    endDate: "2026-12-31"
};

async function registerAndLogin(email, password = "TestPassword123!") {
    const agent = request.agent(app);

    await agent
        .post("/register")
        .type("form")
        .send({ name: "Test User", email, password })
        .expect(200);

    await agent
        .post("/login")
        .type("form")
        .send({ email, password })
        .expect(302)
        .expect("Location", "/dashboard");

    const tokenResponse = await agent.get("/csrf-token").expect(200);
    return { agent, csrfToken: tokenResponse.body.csrfToken };
}

async function clearSessionStore() {
    await new Promise((resolve, reject) => {
        sessionStore.clear((error) => error ? reject(error) : resolve());
    });
}

beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.SESSION_SECRET = "jest-only-session-secret-not-for-production";
    process.env.MONGOMS_DOWNLOAD_DIR = path.join(os.tmpdir(), "medicine-reminder-mongodb-binaries");

    mongoServer = await MongoMemoryServer.create();
    const testMongoUri = mongoServer.getUri("medicine_reminder_test");
    process.env.MONGO_URI = testMongoUri;

    await mongoose.connect(testMongoUri);

    app = require("../server");
    sessionStore = app.locals.sessionStore;
    User = require("../models/User");
    Medicine = require("../models/Medicine");
    ReminderEvent = require("../models/ReminderEvent");
    await ReminderEvent.init();
}, 300000);

afterEach(async () => {
    if (!User || !Medicine || !sessionStore) {
        return;
    }

    await Promise.all([
        User.deleteMany({}),
        Medicine.deleteMany({}),
        ReminderEvent?.deleteMany({})
    ]);
    await clearSessionStore();
});

afterAll(async () => {
    if (sessionStore) {
        await sessionStore.close();
    }
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }
    if (mongoServer) {
        await mongoServer.stop();
    }
});

describe("authentication and session routes", () => {
    test("registers a user, stores a password hash, and logs in", async () => {
        const agent = request.agent(app);
        const password = "TestPassword123!";

        await agent
            .post("/register")
            .type("form")
            .send({ name: "A User", email: "a@example.test", password })
            .expect(200);

        const user = await User.findOne({ email: "a@example.test" });
        expect(user.password).not.toBe(password);
        await expect(user.comparePassword(password)).resolves.toBe(true);

        await agent
            .post("/login")
            .type("form")
            .send({ email: "a@example.test", password })
            .expect(302)
            .expect("Location", "/dashboard");

        await agent.get("/dashboard").expect(200);
    });

    test("returns the same invalid-credentials response for unknown users and wrong passwords", async () => {
        await request(app)
            .post("/login")
            .type("form")
            .send({ email: "missing@example.test", password: "WrongPassword123!" })
            .expect(401)
            .expect("Invalid email or password.");

        const { agent } = await registerAndLogin("known@example.test");
        const response = await agent
            .post("/login")
            .type("form")
            .send({ email: "known@example.test", password: "WrongPassword123!" })
            .expect(401);

        expect(response.text).toBe("Invalid email or password.");
    });

    test("rejects unauthenticated dashboard and medicine requests", async () => {
        await request(app).get("/dashboard").expect(302).expect("Location", "/login");
        await request(app).get("/getMedicines").expect(401);
        await request(app).get("/csrf-token").expect(401);
        await request(app).post("/addMedicine").send(validMedicine).expect(401);
        await request(app).put("/updateMedicine/507f1f77bcf86cd799439011").send(validMedicine).expect(401);
        await request(app).delete("/deleteMedicine/507f1f77bcf86cd799439011").expect(401);
        await request(app).put("/takeMedicine/507f1f77bcf86cd799439011").expect(401);
        await request(app).post("/logout").expect(401);
    });

    test("destroys a session at logout and rejects the old session afterwards", async () => {
        const { agent, csrfToken } = await registerAndLogin("logout@example.test");

        const response = await agent
            .post("/logout")
            .set("X-CSRF-Token", csrfToken)
            .expect(302)
            .expect("Location", "/login");

        expect(response.headers["set-cookie"].join(";")).toContain("connect.sid=;");
        await agent.get("/getMedicines").expect(401);
        await agent.get("/dashboard").expect(302).expect("Location", "/login");
    });
});

describe("medicine CRUD, CSRF, and ownership", () => {
    test("requires a valid CSRF token for medicine writes", async () => {
        const { agent, csrfToken } = await registerAndLogin("csrf@example.test");

        await agent.post("/addMedicine").send(validMedicine).expect(403);
        await agent
            .post("/addMedicine")
            .set("X-CSRF-Token", "incorrect-token")
            .send(validMedicine)
            .expect(403);
        expect(await Medicine.countDocuments()).toBe(0);

        await agent
            .post("/addMedicine")
            .set("X-CSRF-Token", csrfToken)
            .send(validMedicine)
            .expect(201);
        const medicine = await Medicine.findOne({ medicineName: validMedicine.medicineName });

        const protectedWrites = [
            () => agent.put(`/updateMedicine/${medicine._id}`).send({ ...validMedicine, medicineName: "Changed" }),
            () => agent.delete(`/deleteMedicine/${medicine._id}`),
            () => agent.put(`/takeMedicine/${medicine._id}`),
            () => agent.post("/logout")
        ];

        for (const sendWrite of protectedWrites) {
            await sendWrite().expect(403);
            await sendWrite().set("X-CSRF-Token", "incorrect-token").expect(403);
        }

        const unchangedMedicine = await Medicine.findById(medicine._id);
        expect(unchangedMedicine.medicineName).toBe(validMedicine.medicineName);
        expect(unchangedMedicine.taken).toBe(false);
        expect(await agent.get("/getMedicines")).toHaveProperty("status", 200);

        await agent
            .post("/addMedicine")
            .set("X-CSRF-Token", csrfToken)
            .send({ ...validMedicine, medicineName: "Second valid medicine" })
            .expect(201);
        expect(await Medicine.countDocuments()).toBe(2);
    });

    test("creates, lists, updates, marks taken, and deletes a medicine", async () => {
        const { agent, csrfToken } = await registerAndLogin("crud@example.test");
        const user = await User.findOne({ email: "crud@example.test" });

        const created = await agent
            .post("/addMedicine")
            .set("X-CSRF-Token", csrfToken)
            .send({ ...validMedicine, userId: new mongoose.Types.ObjectId().toString() })
            .expect(201);

        const medicine = await Medicine.findOne({ medicineName: validMedicine.medicineName });
        expect(medicine.userId.toString()).toBe(user._id.toString());
        expect(created.body.message).toBe("Medicine added.");

        const list = await agent.get("/getMedicines").expect(200);
        expect(list.body).toHaveLength(1);
        expect(list.body[0].medicineName).toBe(validMedicine.medicineName);

        const updatedMedicine = { ...validMedicine, medicineName: "Updated vitamin" };
        await agent
            .put(`/updateMedicine/${medicine._id}`)
            .set("X-CSRF-Token", csrfToken)
            .send(updatedMedicine)
            .expect(200);
        expect((await Medicine.findById(medicine._id)).medicineName).toBe("Updated vitamin");

        await agent
            .put(`/takeMedicine/${medicine._id}`)
            .set("X-CSRF-Token", csrfToken)
            .expect(200);
        expect((await Medicine.findById(medicine._id)).taken).toBe(true);

        await agent
            .delete(`/deleteMedicine/${medicine._id}`)
            .set("X-CSRF-Token", csrfToken)
            .expect(200);
        expect(await Medicine.findById(medicine._id)).toBeNull();
    });

    test("isolates two users and rejects cross-user update, delete, and mark-as-taken", async () => {
        const userA = await registerAndLogin("owner-a@example.test");
        const userB = await registerAndLogin("owner-b@example.test");

        await userA.agent
            .post("/addMedicine")
            .set("X-CSRF-Token", userA.csrfToken)
            .send({ ...validMedicine, medicineName: "A medicine" })
            .expect(201);
        await userB.agent
            .post("/addMedicine")
            .set("X-CSRF-Token", userB.csrfToken)
            .send({ ...validMedicine, medicineName: "B medicine" })
            .expect(201);

        const medicineA = await Medicine.findOne({ medicineName: "A medicine" });
        const medicineB = await Medicine.findOne({ medicineName: "B medicine" });

        expect((await userA.agent.get("/getMedicines").expect(200)).body.map((item) => item.medicineName))
            .toEqual(["A medicine"]);
        expect((await userB.agent.get("/getMedicines").expect(200)).body.map((item) => item.medicineName))
            .toEqual(["B medicine"]);

        await userB.agent
            .put(`/updateMedicine/${medicineA._id}`)
            .set("X-CSRF-Token", userB.csrfToken)
            .send({ ...validMedicine, medicineName: "Cross-user update" })
            .expect(404);
        await userB.agent
            .delete(`/deleteMedicine/${medicineA._id}`)
            .set("X-CSRF-Token", userB.csrfToken)
            .expect(404);
        await userB.agent
            .put(`/takeMedicine/${medicineA._id}`)
            .set("X-CSRF-Token", userB.csrfToken)
            .expect(404);

        const unchangedMedicineA = await Medicine.findById(medicineA._id);
        expect(unchangedMedicineA.medicineName).toBe("A medicine");
        expect(unchangedMedicineA.taken).toBe(false);
        expect(await Medicine.findById(medicineB._id)).not.toBeNull();
    });

    test("keeps legacy medicines without an owner untouched and unavailable", async () => {
        const { agent, csrfToken } = await registerAndLogin("legacy@example.test");
        const legacyId = new mongoose.Types.ObjectId();
        await Medicine.collection.insertOne({
            _id: legacyId,
            medicineName: "Legacy medicine",
            medicineTime: "12:00",
            startDate: "2026-01-01",
            endDate: "2026-12-31",
            taken: false,
            lastTakenDate: ""
        });

        expect((await agent.get("/getMedicines").expect(200)).body).toEqual([]);
        await agent
            .put(`/updateMedicine/${legacyId}`)
            .set("X-CSRF-Token", csrfToken)
            .send({ ...validMedicine, medicineName: "Should not update" })
            .expect(404);
        await agent
            .delete(`/deleteMedicine/${legacyId}`)
            .set("X-CSRF-Token", csrfToken)
            .expect(404);
        await agent
            .put(`/takeMedicine/${legacyId}`)
            .set("X-CSRF-Token", csrfToken)
            .expect(404);

        const legacyRecord = await Medicine.collection.findOne({ _id: legacyId });
        expect(legacyRecord).not.toBeNull();
        expect(legacyRecord.userId).toBeUndefined();
        expect(legacyRecord.medicineName).toBe("Legacy medicine");
        expect(legacyRecord.taken).toBe(false);
    });
});

describe("medicine calendar downloads", () => {
    async function createCalendarMedicine(schedule = {}) {
        const { agent, csrfToken } = await registerAndLogin("calendar-owner@example.test");
        const medicine = { ...validMedicine, ...schedule };

        await agent.post("/addMedicine")
            .set("X-CSRF-Token", csrfToken)
            .send(medicine)
            .expect(201);

        const { body: [savedMedicine] } = await agent.get("/getMedicines").expect(200);
        return { agent, url: `/medicines/${savedMedicine._id}/calendar.ics` };
    }

    test("lets the owner download an uncached calendar attachment", async () => {
        const { agent, url } = await createCalendarMedicine();

        await agent.get(url)
            .expect(200)
            .expect("Content-Type", /^text\/calendar\b/)
            .expect("Content-Disposition", 'attachment; filename="medicine-reminder.ics"')
            .expect("Cache-Control", "no-store");
    });

    test("generates a folded iCalendar event with a generic title and no private fields", async () => {
        const medicineName = "Private medicine; name, with \\ and\r\nX-PRIVATE:do not export";
        const { agent, url } = await createCalendarMedicine({ medicineName });
        const { text } = await agent.get(url).expect(200);
        const physicalLines = text.split("\r\n");

        expect(physicalLines.pop()).toBe("");
        expect(physicalLines.every((line) => !/[\r\n]/.test(line) && Buffer.byteLength(line) <= 75)).toBe(true);
        expect(physicalLines.some((line) => line.startsWith(" "))).toBe(true);

        const lines = text.replace(/\r\n /g, "").trimEnd().split("\r\n");
        expect(lines).toEqual([
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            expect.stringMatching(/^PRODID:.+$/),
            "BEGIN:VEVENT",
            expect.stringMatching(/^UID:[a-f0-9]{64}@medicine-reminder$/),
            expect.stringMatching(/^DTSTAMP:\d{8}T\d{6}Z$/),
            "DTSTART:20260101T083000",
            "RRULE:FREQ=DAILY;UNTIL=20261231T083000",
            "SUMMARY:Medicine Reminder",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "TRIGGER:PT0S",
            "DESCRIPTION:Medicine Reminder",
            "END:VALARM",
            "END:VEVENT",
            "END:VCALENDAR"
        ]);
    });

    test("includes both ends of the daily recurrence", async () => {
        const { agent, url } = await createCalendarMedicine({
            startDate: "2026-03-10",
            endDate: "2026-03-12"
        });
        const { text } = await agent.get(url).expect(200);

        expect(text).toContain("\r\nDTSTART:20260310T083000\r\n");
        expect(text).toContain("\r\nRRULE:FREQ=DAILY;UNTIL=20260312T083000\r\n");
    });

    test("uses the scheduled floating local time and an alarm at the event start", async () => {
        const { agent, url } = await createCalendarMedicine({ medicineTime: "17:45" });
        const { text } = await agent.get(url).expect(200);

        expect(text).toContain("\r\nDTSTART:20260101T174500\r\n");
        expect(text).toContain("\r\nRRULE:FREQ=DAILY;UNTIL=20261231T174500\r\n");
        expect(text).toContain("\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0S\r\n");
    });

    test("exports one occurrence when the start and end date are the same", async () => {
        const { agent, url } = await createCalendarMedicine({
            startDate: "2026-02-19",
            endDate: "2026-02-19"
        });
        const { text } = await agent.get(url).expect(200);

        expect(text).toContain("\r\nDTSTART:20260219T083000\r\n");
        expect(text).toContain("\r\nRRULE:FREQ=DAILY;UNTIL=20260219T083000\r\n");
    });

    test("exports a daily schedule across a month boundary and leap day", async () => {
        const { agent, url } = await createCalendarMedicine({
            startDate: "2028-02-28",
            endDate: "2028-03-01"
        });
        const { text } = await agent.get(url).expect(200);

        expect(text).toContain("\r\nDTSTART:20280228T083000\r\n");
        expect(text).toContain("\r\nRRULE:FREQ=DAILY;UNTIL=20280301T083000\r\n");
    });

    test("rejects a calendar download without an authenticated session", async () => {
        const { url } = await createCalendarMedicine();

        await request(app).get(url).expect(401).expect("Please login first.");
    });

    test("hides another user's medicine calendar", async () => {
        const { url } = await createCalendarMedicine();
        const { agent } = await registerAndLogin("calendar-other-user@example.test");

        await agent.get(url).expect(404).expect("Medicine not found.");
    });

    test("returns 400 for an invalid medicine ID", async () => {
        const { agent } = await registerAndLogin("calendar-owner@example.test");

        const response = await agent.get("/medicines/invalid-id/calendar.ics").expect(400);
        expect(response.body).toEqual({ error: "Invalid medicine ID." });
    });
});

describe("persistent reminder history", () => {
    const timeZone = "Asia/Dhaka";

    async function createDueMedicine(email = "reminder-owner@example.test") {
        const { agent, csrfToken } = await registerAndLogin(email);
        const scheduledDate = getLocalDateTime(new Date(), timeZone).date;
        const scheduledTime = "00:00";
        await agent.post("/addMedicine").set("X-CSRF-Token", csrfToken).send({
            medicineName: "Reminder test medicine",
            medicineTime: scheduledTime,
            startDate: scheduledDate,
            endDate: scheduledDate
        }).expect(201);
        const { body: [medicine] } = await agent.get("/getMedicines").expect(200);
        return {
            agent, csrfToken, medicine,
            url: `/medicines/${medicine._id}/reminder-events`,
            occurrence: { scheduledDate, scheduledTime, timeZone }
        };
    }

    test("requires a session for each route and CSRF protection for event creation", async () => {
        const { agent, url, occurrence } = await createDueMedicine();
        await request(app).get("/reminder-events").expect(401);
        await request(app).post(url).send(occurrence).expect(401);
        await agent.post(url).send(occurrence).expect(403);
        expect(await ReminderEvent.countDocuments()).toBe(0);
    });

    test("stores one event under concurrent requests and returns it from a new login", async () => {
        const { agent, csrfToken, medicine, url, occurrence } = await createDueMedicine();
        const trigger = () => agent.post(url).set("X-CSRF-Token", csrfToken).send(occurrence);
        const [first, second] = await Promise.all([trigger(), trigger()]);
        expect([first.status, second.status].sort()).toEqual([200, 201]);

        const saved = await ReminderEvent.findOne({ medicineId: medicine._id }).lean();
        expect(saved.userId.toString()).toBe(medicine.userId);
        expect(saved.triggeredAt).toBeInstanceOf(Date);
        expect(await ReminderEvent.countDocuments()).toBe(1);

        const anotherSession = request.agent(app);
        await anotherSession.post("/login").type("form").send({
            email: "reminder-owner@example.test", password: "TestPassword123!"
        }).expect(302);
        const { body } = await anotherSession.get("/reminder-events").expect(200);
        expect(body.events).toEqual([expect.objectContaining({
            ...occurrence,
            medicineId: medicine._id,
            medicineName: medicine.medicineName,
            triggeredAt: saved.triggeredAt.toISOString(),
            status: "triggered"
        })]);
        expect(body.nextBefore).toBeNull();
        expect((await Medicine.findById(medicine._id)).taken).toBe(false);
    });

    test("limits reads and writes to the owner and rejects a cursor that is not a record ID", async () => {
        const owner = await createDueMedicine();
        const other = await registerAndLogin("reminder-other@example.test");
        await other.agent.post(owner.url).set("X-CSRF-Token", other.csrfToken).send(owner.occurrence).expect(404);
        await owner.agent.post(owner.url).set("X-CSRF-Token", owner.csrfToken).send(owner.occurrence).expect(201);
        await other.agent.get("/reminder-events").expect(200, { events: [], nextBefore: null });
        await owner.agent.get("/reminder-events?before=invalid").expect(400);
        const response = await owner.agent.get("/reminder-events").expect(200);
        await owner.agent.get(`/reminder-events?before=${response.body.events[0]._id}`)
            .expect(200, { events: [], nextBefore: null });
    });

    test("rejects malformed requests, outdated occurrences, and medicines already taken today", async () => {
        const { agent, csrfToken, medicine, url, occurrence } = await createDueMedicine();
        await agent.post("/medicines/invalid/reminder-events").set("X-CSRF-Token", csrfToken).send(occurrence).expect(400);
        await agent.post(url).set("X-CSRF-Token", csrfToken).send({ ...occurrence, timeZone: "Unknown/Zone" }).expect(400);
        await agent.post(url).set("X-CSRF-Token", csrfToken).send({ ...occurrence, scheduledTime: "12:00" }).expect(409);
        await agent.put(`/takeMedicine/${medicine._id}`).set("X-CSRF-Token", csrfToken).send({ timeZone }).expect(200);
        await agent.post(url).set("X-CSRF-Token", csrfToken).send(occurrence).expect(409);
        expect(await ReminderEvent.countDocuments()).toBe(0);
    });

    test("keeps saved history after deletion but cannot trigger a deleted medicine", async () => {
        const { agent, csrfToken, medicine, url, occurrence } = await createDueMedicine();
        await agent.post(url).set("X-CSRF-Token", csrfToken).send(occurrence).expect(201);
        await agent.delete(`/deleteMedicine/${medicine._id}`).set("X-CSRF-Token", csrfToken).expect(200);
        await agent.post(url).set("X-CSRF-Token", csrfToken).send(occurrence).expect(404);
        const { body } = await agent.get("/reminder-events").expect(200);
        expect(body.events).toEqual([expect.objectContaining({ medicineName: medicine.medicineName })]);
    });
});
