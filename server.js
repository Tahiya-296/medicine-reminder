if (require.main === module) {
    require("dotenv").config();
}
const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");
const path = require("path");
const session = require("express-session");
const MongoStore = require("connect-mongo").default;

const User = require("./models/User");
const Medicine = require("./models/Medicine");
const ReminderEvent = require("./models/ReminderEvent");
const createMedicineCalendar = require("./calendar");
const { getLocalDateTime, getDueOccurrence, recordReminderEvent } = require("./reminders");

const app = express();
const sessionSecret = process.env.SESSION_SECRET;
const sessionCookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
};

if (!sessionSecret) {
    throw new Error("SESSION_SECRET environment variable is required.");
}

if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
const sessionStore = MongoStore.create({
    mongoUrl: process.env.MONGO_URI
});
app.locals.sessionStore = sessionStore;

app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: sessionCookieOptions,
    store: sessionStore
}));
app.use(express.static("public"));

function requireAuth(unauthorizedHandler) {
    return (req, res, next) => {
        if (!req.session || !mongoose.isObjectIdOrHexString(req.session.userId)) {
            return unauthorizedHandler(req, res);
        }

        next();
    };
}

const requirePageAuth = requireAuth((req, res) => res.redirect("/login"));
const requireApiAuth = requireAuth((req, res) => res.status(401).send("Please login first."));

function requireCsrfToken(req, res, next) {
    const expectedToken = req.session.csrfToken;
    const providedToken = req.get("x-csrf-token");

    if (typeof expectedToken !== "string" || typeof providedToken !== "string") {
        return res.status(403).json({ error: "Invalid or missing CSRF token." });
    }

    const expectedBuffer = Buffer.from(expectedToken);
    const providedBuffer = Buffer.from(providedToken);

    if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
        return res.status(403).json({ error: "Invalid or missing CSRF token." });
    }

    next();
}

function validateMedicineInput(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Request body must contain medicine details." };
    }

    if (typeof body.medicineName !== "string" || body.medicineName.trim().length === 0) {
        return { error: "Medicine name is required." };
    }

    const medicineName = body.medicineName.trim();
    if (medicineName.length > 120) {
        return { error: "Medicine name must be 120 characters or fewer." };
    }

    const schedule = validateMedicineSchedule(body);
    if (schedule.error) {
        return schedule;
    }

    return { value: { medicineName, ...schedule.value } };
}

function validateMedicineSchedule({ medicineTime, startDate, endDate }) {
    if (typeof medicineTime !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(medicineTime)) {
        return { error: "Medicine time must use the 24-hour HH:MM format." };
    }

    const isValidDate = (value) => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const parsedDate = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
    };

    if (!isValidDate(startDate)) {
        return { error: "Start date must be a valid date in YYYY-MM-DD format." };
    }

    if (!isValidDate(endDate)) {
        return { error: "End date must be a valid date in YYYY-MM-DD format." };
    }

    if (endDate < startDate) {
        return { error: "End date cannot be earlier than start date." };
    }

    return { value: { medicineTime, startDate, endDate } };
}

function validateMedicineId(id, res) {
    if (!mongoose.isObjectIdOrHexString(id)) {
        res.status(400).json({ error: "Invalid medicine ID." });
        return false;
    }

    return true;
}

// ================= PAGES =================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "views", "register.html"));
});

app.get("/register", (req, res) => {
    res.sendFile(path.join(__dirname, "views", "register.html"));
});

app.get("/login", (req, res) => {
    res.sendFile(path.join(__dirname, "views", "login.html"));
});

app.get("/dashboard", requirePageAuth, (req, res) => {
    res.sendFile(path.join(__dirname, "views", "dashboard.html"));
});

app.get("/csrf-token", requireApiAuth, (req, res) => {
    if (!req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    }

    req.session.save((error) => {
        if (error) {
            return res.status(500).json({ error: "Unable to prepare a secure request token." });
        }

        return res.json({ csrfToken: req.session.csrfToken });
    });
});

// ================= REGISTER =================

app.post("/register", async (req, res) => {

    try {

        const newUser = new User({
            name: req.body.name,
            email: req.body.email,
            password: req.body.password
        });

        await newUser.save();

        res.send(`
            <h2>Registration Successful!</h2>
            <p>You can now login.</p>
            <a href="/login">Go to Login</a>
        `);

    } catch (error) {

        console.log(error);
        res.send(error.message);

    }

});

// ================= LOGIN =================

app.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body || {};

        if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
            return res.status(401).send("Invalid email or password.");
        }

        const user = await User.findOne({ email });

        if (!user || !(await user.comparePassword(password))) {
            return res.status(401).send("Invalid email or password.");
        }

        await new Promise((resolve, reject) => {
            req.session.regenerate((error) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve();
            });
        });

        req.session.userId = user._id;

        await new Promise((resolve, reject) => {
            req.session.save((error) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve();
            });
        });

        res.redirect("/dashboard");

    } catch (error) {
        res.status(500).send("Unable to log in. Please try again.");
    }
});

app.post("/logout", requireApiAuth, requireCsrfToken, (req, res) => {
    if (!req.session) {
        res.clearCookie("connect.sid", sessionCookieOptions);
        return res.redirect("/login");
    }

    req.session.destroy((error) => {
        res.clearCookie("connect.sid", sessionCookieOptions);

        if (error) {
            return res.status(500).send("Unable to log out. Please try again.");
        }

        return res.redirect("/login");
    });
});

// ================= ADD MEDICINE =================

app.post("/addMedicine", requireApiAuth, requireCsrfToken, async (req, res) => {
    try {
        const validation = validateMedicineInput(req.body);
        if (validation.error) {
            return res.status(400).json({ error: validation.error });
        }

        const medicine = new Medicine({
            userId: req.session.userId,
            ...validation.value
        });

        await medicine.save();

        res.status(201).json({ message: "Medicine added." });

    } catch (error) {
        res.status(500).json({ error: "Failed to add medicine." });
    }
});

// ================= GET ALL MEDICINES =================

app.get("/getMedicines", requireApiAuth, async (req, res) => {
    try {

        const medicines = await Medicine.find({
            userId: req.session.userId
        });

        res.json(medicines);

    } catch (error) {

        console.log(error);
        res.status(500).send("Error loading medicines.");

    }
});

// ================= REMINDER HISTORY =================
app.get("/reminder-events", requireApiAuth, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const filter = { userId: req.session.userId };
    if (req.query.before !== undefined) {
        if (!validateMedicineId(req.query.before, res)) {
            return;
        }
        filter._id = { $lt: req.query.before };
    }

    try {
        const events = await ReminderEvent.find(filter)
            .sort({ _id: -1 })
            .limit(51)
            .select("medicineId medicineName scheduledDate scheduledTime timeZone triggeredAt status")
            .lean();
        const nextBefore = events.length > 50 ? String(events[49]._id) : null;
        return res.json({ events: events.slice(0, 50), nextBefore });
    } catch (error) {
        console.error("Unable to read reminder history:", error.name);
        return res.status(500).json({ error: "Unable to read reminder history." });
    }
});

app.post("/medicines/:id/reminder-events", requireApiAuth, requireCsrfToken, async (req, res) => {
    if (!validateMedicineId(req.params.id, res)) {
        return;
    }

    const triggeredAt = new Date();
    const { timeZone, scheduledDate, scheduledTime } = req.body || {};
    const local = getLocalDateTime(triggeredAt, timeZone);
    if (!local || typeof scheduledDate !== "string" || typeof scheduledTime !== "string") {
        return res.status(400).json({ error: "A scheduled date, time, and valid time zone are required." });
    }

    try {
        const userId = req.session.userId;
        const medicine = await Medicine.findOne({ _id: req.params.id, userId }).lean();
        if (!medicine) {
            return res.status(404).json({ error: "Medicine not found." });
        }
        if (validateMedicineSchedule(medicine).error) {
            return res.status(422).json({ error: "The medicine schedule is invalid." });
        }

        const occurrence = getDueOccurrence(medicine, local);
        if (!occurrence || occurrence.scheduledDate !== scheduledDate || occurrence.scheduledTime !== scheduledTime) {
            return res.status(409).json({ error: "This reminder occurrence is no longer available or is not due." });
        }

        const created = await recordReminderEvent(ReminderEvent, {
            userId,
            medicineId: medicine._id,
            medicineName: medicine.medicineName,
            ...occurrence,
            triggeredAt,
            status: "triggered"
        });
        return res.status(created ? 201 : 200).json({ created });
    } catch (error) {
        console.error("Unable to record reminder:", error.name);
        return res.status(500).json({ error: "Unable to record reminder." });
    }
});

// ================= DOWNLOAD MEDICINE CALENDAR =================
app.get("/medicines/:id/calendar.ics", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
}, requireApiAuth, async (req, res) => {
    try {
        if (!validateMedicineId(req.params.id, res)) {
            return;
        }

        const medicine = await Medicine.findOne({
            _id: req.params.id,
            userId: req.session.userId
        }).select("medicineTime startDate endDate");

        if (!medicine) {
            return res.status(404).send("Medicine not found.");
        }

        const schedule = validateMedicineSchedule(medicine);
        if (schedule.error) {
            return res.status(422).send("The medicine schedule is invalid.");
        }

        const calendar = createMedicineCalendar(medicine, sessionSecret);
        res.attachment("medicine-reminder.ics").type("text/calendar").send(calendar);
    } catch (error) {
        console.log(error);
        res.status(500).send("Failed to download medicine calendar.");
    }
});

// ================= DELETE MEDICINE =================

app.delete("/deleteMedicine/:id", requireApiAuth, requireCsrfToken, async (req, res) => {
    try {
        if (!validateMedicineId(req.params.id, res)) {
            return;
        }

        const medicine = await Medicine.findOneAndDelete({
            _id: req.params.id,
            userId: req.session.userId
        });

        if (!medicine) {
            return res.status(404).send("Medicine not found.");
        }

        res.send("Medicine Deleted");

    } catch (error) {

        console.log(error);
        res.status(500).send("Delete Failed");

    }
});

// ================= UPDATE MEDICINE =================

app.put("/updateMedicine/:id", requireApiAuth, requireCsrfToken, async (req, res) => {
    try {
        if (!validateMedicineId(req.params.id, res)) {
            return;
        }

        const validation = validateMedicineInput(req.body);
        if (validation.error) {
            return res.status(400).json({ error: validation.error });
        }

        const medicine = await Medicine.findOneAndUpdate(
            {
                _id: req.params.id,
                userId: req.session.userId
            },
            validation.value,
            {
                new: true,
                runValidators: true
            }
        );

        if (!medicine) {
            return res.status(404).send("Medicine not found.");
        }

        res.send("Medicine Updated");

    } catch (error) {

        console.log(error);
        res.status(500).send("Update Failed");

    }
});

// ================= MARK MEDICINE AS TAKEN =================

app.put("/takeMedicine/:id", requireApiAuth, requireCsrfToken, async (req, res) => {
    try {
        if (!validateMedicineId(req.params.id, res)) {
            return;
        }

        const timeZone = req.body?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
        const local = getLocalDateTime(new Date(), timeZone);
        if (!local) {
            return res.status(400).json({ error: "A valid time zone is required." });
        }

        const medicine = await Medicine.findOneAndUpdate(
            {
                _id: req.params.id,
                userId: req.session.userId
            },
            {
                taken: true,
                lastTakenDate: local.date
            },
            {
                new: true
            }
        );

        if (!medicine) {
            return res.status(404).send("Medicine not found.");
        }

        res.send("Medicine marked as taken");

    } catch (error) {

        console.log(error);

        res.status(500).send(
            "Failed to mark medicine as taken"
        );

    }
});

// ================= SERVER STARTUP =================

if (require.main === module) {
    mongoose.connect(process.env.MONGO_URI)
        .then(() => ReminderEvent.init())
        .then(() => {
            console.log("MongoDB connected");

            app.listen(process.env.PORT || 3000, () => {
                console.log("Server running on port " + (process.env.PORT || 3000));
            });
        })
        .catch(() => {
            console.error("Unable to connect to MongoDB. Check the server configuration.");
            process.exitCode = 1;
        });
}

module.exports = app;
