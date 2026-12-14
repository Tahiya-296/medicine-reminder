const crypto = require("node:crypto");

function escapeCalendarText(value) {
    return value
        .replace(/\\/g, "\\\\")
        .replace(/\r\n|\r|\n/g, "\\n")
        .replace(/[,;]/g, "\\$&");
}

function foldCalendarLine(line) {
    let folded = "";
    let lineBytes = 0;

    for (const character of line) {
        const characterBytes = Buffer.byteLength(character, "utf8");
        if (lineBytes + characterBytes > 75) {
            folded += "\r\n ";
            lineBytes = 1;
        }

        folded += character;
        lineBytes += characterBytes;
    }

    return folded;
}

function createMedicineCalendar(medicine, sessionSecret) {
    const time = `${medicine.medicineTime.replace(":", "")}00`;
    const start = `${medicine.startDate.replace(/-/g, "")}T${time}`;
    const end = `${medicine.endDate.replace(/-/g, "")}T${time}`;
    // Keep the event ID stable across downloads without exporting the database ID.
    const uid = crypto.createHmac("sha256", sessionSecret)
        .update(`medicine-calendar:${medicine._id}`)
        .digest("hex");
    const timestamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const title = escapeCalendarText("Medicine Reminder");

    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Medicine Reminder//Calendar Export//EN",
        "BEGIN:VEVENT",
        `UID:${uid}@medicine-reminder`,
        `DTSTAMP:${timestamp}`,
        `DTSTART:${start}`,
        `RRULE:FREQ=DAILY;UNTIL=${end}`,
        `SUMMARY:${title}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "TRIGGER:PT0S",
        `DESCRIPTION:${title}`,
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR"
    ];

    return `${lines.map(foldCalendarLine).join("\r\n")}\r\n`;
}

module.exports = createMedicineCalendar;
