import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: [
        'appointment_booked',
        'appointment_confirmed',
        'appointment_rejected',
        'appointment_cancelled',
        'appointment_completed',
        'appointment_rescheduled',
        'prescription_added',
        'doctor_approved',
        'account_deactivated',
        'general',
      ],
      default: 'general',
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    relatedId: { type: mongoose.Schema.Types.ObjectId },
    relatedModel: { type: String, enum: ['Appointment', 'Prescription', 'User', ''] },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
