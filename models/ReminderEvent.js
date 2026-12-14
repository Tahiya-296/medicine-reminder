const mongoose = require("mongoose");

const reminderEventSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    medicineName: { type: String, required: true },
    scheduledDate: { type: String, required: true },
    scheduledTime: { type: String, required: true },
    timeZone: { type: String, required: true },
    triggeredAt: { type: Date, required: true },
    status: { type: String, enum: ["triggered"], required: true }
});

reminderEventSchema.index(
    { userId: 1, medicineId: 1, scheduledDate: 1, scheduledTime: 1 },
    { unique: true }
);
reminderEventSchema.index({ userId: 1, _id: -1 });

module.exports = mongoose.model("ReminderEvent", reminderEventSchema);
