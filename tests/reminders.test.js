const { getLocalDateTime, getDueOccurrence, recordReminderEvent } = require("../reminders");

const medicine = { startDate: "2026-12-14", endDate: "2026-12-15", medicineTime: "08:30" };

test("uses the supplied zone across midnight, independently of the server zone", () => {
    const now = new Date("2026-12-14T18:00:00.000Z");
    expect(getLocalDateTime(now, "Asia/Dhaka")).toEqual({ date: "2026-12-15", time: "00:00", timeZone: "Asia/Dhaka" });
    expect(getLocalDateTime(now, "UTC").date).toBe("2026-12-14");
    expect(getLocalDateTime(now, "Invalid/Zone")).toBeNull();
});

test("becomes eligible at the scheduled minute and remains eligible afterward", () => {
    const at = (instant) => getDueOccurrence(medicine, getLocalDateTime(new Date(instant), "Asia/Dhaka"));
    expect(at("2026-12-14T02:29:59Z")).toBeNull();
    expect(at("2026-12-14T02:30:00Z")).toMatchObject({ scheduledDate: "2026-12-14", scheduledTime: "08:30" });
    expect(at("2026-12-14T02:30:30Z")).toMatchObject({ scheduledDate: "2026-12-14", scheduledTime: "08:30" });
    expect(at("2026-12-15T02:30:30Z")).toMatchObject({ scheduledDate: "2026-12-15" });
    expect(at("2026-12-16T02:30:30Z")).toBeNull();
});

test("suppresses the current taken date and leaves future dates eligible", () => {
    const taken = { ...medicine, taken: true, lastTakenDate: "2026-12-14" };
    expect(getDueOccurrence(taken, getLocalDateTime(new Date("2026-12-14T15:00:00Z"), "UTC"))).toBeNull();
    expect(getDueOccurrence(taken, getLocalDateTime(new Date("2026-12-15T15:00:00Z"), "UTC"))).not.toBeNull();
});

test("maps both sides of a fall-back clock change to the same occurrence", () => {
    const repeated = { startDate: "2026-11-01", endDate: "2026-11-01", medicineTime: "01:30" };
    const at = (instant) => getDueOccurrence(repeated, getLocalDateTime(new Date(instant), "America/New_York"));
    const first = at("2026-11-01T05:30:00Z");
    expect(first).toMatchObject({ scheduledDate: "2026-11-01", scheduledTime: "01:30" });
    expect(at("2026-11-01T06:30:00Z")).toEqual(first);
});

test("distinguishes a successful insert, duplicate occurrence, and other storage failures", async () => {
    const event = { scheduledDate: "2026-12-14", scheduledTime: "08:30" };
    const databaseError = new Error("Database unavailable");
    const events = { create: jest.fn()
        .mockResolvedValueOnce(event)
        .mockRejectedValueOnce({ code: 11000, keyPattern: { scheduledDate: 1, scheduledTime: 1 } })
        .mockRejectedValueOnce(databaseError) };
    await expect(recordReminderEvent(events, event)).resolves.toBe(true);
    await expect(recordReminderEvent(events, event)).resolves.toBe(false);
    await expect(recordReminderEvent(events, event)).rejects.toBe(databaseError);
    expect(events.create).toHaveBeenCalledWith(event);
});
