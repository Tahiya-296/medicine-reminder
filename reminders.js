function getLocalDateTime(now, timeZone) {
    if (typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(timeZone)) {
        return null;
    }

    try {
        const formatter = new Intl.DateTimeFormat("en-GB", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        });
        const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
        return {
            date: `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`,
            time: `${parts.hour}:${parts.minute}`,
            timeZone: formatter.resolvedOptions().timeZone
        };
    } catch (error) {
        if (error instanceof RangeError) {
            return null;
        }
        throw error;
    }
}

function getDueOccurrence(medicine, { date, time, timeZone }) {
    if (date < medicine.startDate || date > medicine.endDate || time < medicine.medicineTime) {
        return null;
    }
    if (medicine.taken && medicine.lastTakenDate === date) {
        return null;
    }
    return { scheduledDate: date, scheduledTime: medicine.medicineTime, timeZone };
}

async function recordReminderEvent(events, event) {
    try {
        await events.create(event);
        return true;
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.scheduledDate && error.keyPattern?.scheduledTime) {
            return false;
        }
        throw error;
    }
}

module.exports = { getLocalDateTime, getDueOccurrence, recordReminderEvent };
