const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { chromium } = require("playwright");

async function capture(target, filename) {
    const directory = process.env.DASHBOARD_TEST_SCREENSHOTS;
    if (directory) {
        await fs.mkdir(directory, { recursive: true });
        await target.screenshot({ path: path.join(directory, filename) });
    }
}

async function clickWithDialog(page, button, message, dismiss = false) {
    const dialog = page.waitForEvent("dialog");
    const click = button.click();
    const prompt = await dialog;
    await (dismiss ? prompt.dismiss() : prompt.accept());
    await click;
    assert.equal(prompt.message(), message);
}

test("authenticated dashboard edits and deletes the selected record and preserves other workflows", {
    timeout: 360000
}, async (t) => {
    const mongo = await MongoMemoryServer.create();
    t.after(() => mongo.stop());
    process.env.NODE_ENV = "test";
    process.env.MONGO_URI = mongo.getUri("medicine_reminder_browser_test");
    process.env.SESSION_SECRET = "local-browser-test-only-session-secret";

    await mongoose.connect(process.env.MONGO_URI);
    t.after(() => mongoose.disconnect());
    const app = require("../server");
    t.after(() => app.locals.sessionStore.close());
    await require("../models/ReminderEvent").init();
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
    t.after(() => browser.close());
    const page = await browser.newPage({
        viewport: { width: 1024, height: 1070 },
        deviceScaleFactor: 1.5,
        timezoneId: "UTC"
    });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(`${baseUrl}/register`);
    await page.locator('[name="name"]').fill("Dashboard Demo");
    await page.locator('[name="email"]').fill("dashboard-demo@example.test");
    await page.locator('[name="password"]').fill("DemoPassword123!");
    await page.getByRole("button", { name: "Register" }).click();
    await page.getByText("Registration Successful!").waitFor();
    await page.getByRole("link", { name: "Go to Login" }).click();
    await page.locator('[name="email"]').fill("dashboard-demo@example.test");
    await page.locator('[name="password"]').fill("DemoPassword123!");
    await page.getByRole("button", { name: "Login" }).click();
    await page.waitForURL(`${baseUrl}/dashboard`);

    const form = page.locator("#medicineForm");
    const nameInput = form.locator('[name="medicineName"]');
    const timeInput = form.locator('[name="medicineTime"]');
    const startInput = form.locator('[name="startDate"]');
    const endInput = form.locator('[name="endDate"]');
    const submit = form.locator("#submitButton");
    const card = (name) => page.locator(".medicine-card").filter({ hasText: name });
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

    await nameInput.fill("Vitamin D (demo)");
    await timeInput.fill("08:30");
    await startInput.fill(tomorrow);
    await endInput.fill(nextWeek);
    await submit.click();
    const original = card("Vitamin D (demo)");
    await original.waitFor();

    await nameInput.fill("Daily supplement (demo)");
    await timeInput.fill("00:00");
    await startInput.fill(today);
    await endInput.fill(nextWeek);
    await submit.click();
    const other = card("Daily supplement (demo)");
    await other.waitFor();

    await original.getByRole("button", { name: "Edit" }).click();
    assert.deepEqual(await Promise.all([
        nameInput.inputValue(), timeInput.inputValue(), startInput.inputValue(), endInput.inputValue(), submit.textContent()
    ]), ["Vitamin D (demo)", "08:30", tomorrow, nextWeek, "Update Medicine"]);
    await capture(form, "07-edit-medicine.png");

    await endInput.fill(today);
    await clickWithDialog(page, submit, "Failed to update medicine.");
    await original.waitFor();
    assert.equal(await endInput.inputValue(), today);

    await nameInput.fill("Vitamin D updated (demo)");
    await timeInput.fill("09:45");
    await endInput.fill(nextWeek);
    await clickWithDialog(page, submit, "Medicine Updated Successfully!");
    const updated = card("Vitamin D updated (demo)");
    await updated.waitFor();
    assert.match(await updated.textContent(), /9:45 AM/);
    assert.match(await other.textContent(), /12:00 AM/);
    assert.equal(await nameInput.inputValue(), "");
    await capture(updated, "07b-updated-medicine.png");

    const popup = page.waitForEvent("dialog");
    const reload = page.reload();
    const reminder = await popup;
    assert.match(reminder.message(), /Daily supplement \(demo\)/);
    await reminder.accept();
    await reload;
    await updated.waitFor();
    assert.match(await updated.textContent(), /9:45 AM/);
    await other.waitFor();

    await updated.getByRole("button", { name: "Edit" }).click();
    const deleteButton = updated.getByRole("button", { name: "Delete" });
    await clickWithDialog(page, deleteButton, "Delete this medicine?", true);
    await updated.waitFor();
    assert.equal(await nameInput.inputValue(), "Vitamin D updated (demo)");

    const confirmation = page.waitForEvent("dialog");
    const deletion = deleteButton.click();
    const confirm = await confirmation;
    assert.equal(confirm.message(), "Delete this medicine?");
    const deletionResult = page.waitForEvent("dialog");
    await confirm.accept();
    const success = await deletionResult;
    assert.equal(success.message(), "Medicine deleted successfully.");
    await success.accept();
    await deletion;
    await updated.waitFor({ state: "detached" });
    await other.waitFor();
    assert.equal(await nameInput.inputValue(), "");
    assert.equal(await submit.textContent(), "+ Add Medicine");

    await page.reload();
    await other.waitFor();
    assert.equal(await updated.count(), 0);
    await page.getByText("Reminder history", { exact: true }).click();
    await page.locator("#reminderHistoryEntries").getByText(/Daily supplement \(demo\)/).waitFor();
    await capture(page, "04-user-dashboard.png");
    await capture(other, "06-medicine-management.png");

    const downloading = page.waitForEvent("download");
    await other.getByRole("link", { name: "Download Calendar Reminder" }).click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), "medicine-reminder.ics");
    const calendar = await fs.readFile(await download.path(), "utf8");
    assert.match(calendar, /BEGIN:VCALENDAR/);
    assert.match(calendar, /RRULE:FREQ=DAILY/);

    await other.getByText("Mark taken", { exact: true }).click();
    await other.getByText("Taken", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Logout" }).click();
    await page.waitForURL(`${baseUrl}/login`);
    await page.goto(`${baseUrl}/dashboard`);
    await page.waitForURL(`${baseUrl}/login`);
    assert.deepEqual(pageErrors, []);
});
