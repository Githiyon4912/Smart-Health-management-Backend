import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import User from '../models/User.js';
import { createNotification } from '../utils/notificationHelper.js';

const getDayName = (date) => {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return days[new Date(date).getDay()];
};

const isSlotAvailable = (doctor, date, timeSlot) => {
  const dayName = getDayName(date);
  const daySchedule = doctor.availableDays.find((d) => d.day === dayName);

  if (!daySchedule) return false;

  return daySchedule.slots.some(
    (slot) => slot.start === timeSlot.start && slot.end === timeSlot.end
  );
};

export const bookAppointment = async (req, res, next) => {
  try {
    const { doctorId, date, timeSlot, reason, symptoms } = req.body;

    if (!doctorId || !date || !timeSlot?.start || !timeSlot?.end) {
      return res.status(400).json({
        success: false,
        message: 'Doctor, date, and time slot are required',
      });
    }

    const doctorUser = await User.findById(doctorId);
    if (!doctorUser || doctorUser.role !== 'doctor' || !doctorUser.isApproved) {
      return res.status(404).json({ success: false, message: 'Doctor not found or not approved' });
    }

    const doctorProfile = await Doctor.findOne({ user: doctorId });
    if (!doctorProfile) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found' });
    }

    const appointmentDate = new Date(date);
    if (!isSlotAvailable(doctorProfile, appointmentDate, timeSlot)) {
      return res.status(400).json({ success: false, message: 'Selected time slot is not available' });
    }

    const startOfDay = new Date(appointmentDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(appointmentDate);
    endOfDay.setHours(23, 59, 59, 999);

    const existing = await Appointment.findOne({
      doctor: doctorId,
      date: { $gte: startOfDay, $lte: endOfDay },
      'timeSlot.start': timeSlot.start,
      status: { $in: ['pending', 'confirmed'] },
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Time slot already booked' });
    }

    const appointment = await Appointment.create({
      patient: req.user._id,
      doctor: doctorId,
      doctorProfile: doctorProfile._id,
      date: appointmentDate,
      timeSlot,
      reason,
      symptoms,
      status: 'pending',
    });

    await createNotification({
      userId: doctorId,
      type: 'appointment_booked',
      title: 'New Appointment Request',
      message: `${req.user.name} booked an appointment for ${appointmentDate.toDateString()} at ${timeSlot.start}`,
      relatedId: appointment._id,
      relatedModel: 'Appointment',
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('patient', 'name email phone')
      .populate('doctor', 'name email avatar');

    res.status(201).json({
      success: true,
      message: 'Appointment booked successfully',
      appointment: populated,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyAppointments = async (req, res, next) => {
  try {
    const { status } = req.query;
    const filter = {};

    if (req.user.role === 'patient') {
      filter.patient = req.user._id;
    } else if (req.user.role === 'doctor') {
      filter.doctor = req.user._id;
    }

    if (status) filter.status = status;

    const appointments = await Appointment.find(filter)
      .populate('patient', 'name email phone avatar')
      .populate('doctor', 'name email avatar')
      .sort({ date: -1 });

    res.json({ success: true, appointments });
  } catch (error) {
    next(error);
  }
};

export const getAppointmentById = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('patient', 'name email phone avatar dateOfBirth gender bloodGroup')
      .populate('doctor', 'name email avatar');

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    const isAuthorized =
      appointment.patient._id.toString() === req.user._id.toString() ||
      appointment.doctor._id.toString() === req.user._id.toString() ||
      req.user.role === 'admin';

    if (!isAuthorized) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    res.json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
};

export const updateAppointmentStatus = async (req, res, next) => {
  try {
    const { status, notes, cancellationReason } = req.body;
    const validStatuses = ['confirmed', 'rejected', 'completed', 'cancelled'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const appointment = await Appointment.findById(req.params.id);

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (req.user.role === 'doctor') {
      if (appointment.doctor.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
      if (!['confirmed', 'rejected', 'completed'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid status for doctor' });
      }
    } else if (req.user.role === 'patient') {
      if (appointment.patient.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
      if (status !== 'cancelled') {
        return res.status(400).json({ success: false, message: 'Patients can only cancel appointments' });
      }
      appointment.cancelledBy = 'patient';
      appointment.cancellationReason = cancellationReason;
    }

    appointment.status = status;
    if (notes) appointment.notes = notes;

    await appointment.save();

    const notificationTypes = {
      confirmed: 'appointment_confirmed',
      rejected: 'appointment_rejected',
      completed: 'appointment_completed',
      cancelled: 'appointment_cancelled',
    };

    const notifyUserId =
      req.user.role === 'doctor' ? appointment.patient : appointment.doctor;

    await createNotification({
      userId: notifyUserId,
      type: notificationTypes[status],
      title: `Appointment ${status.charAt(0).toUpperCase() + status.slice(1)}`,
      message: `Your appointment on ${new Date(appointment.date).toDateString()} has been ${status}`,
      relatedId: appointment._id,
      relatedModel: 'Appointment',
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('patient', 'name email phone')
      .populate('doctor', 'name email avatar');

    res.json({ success: true, message: `Appointment ${status}`, appointment: populated });
  } catch (error) {
    next(error);
  }
};

export const rescheduleAppointment = async (req, res, next) => {
  try {
    const { date, timeSlot } = req.body;

    if (!date || !timeSlot?.start || !timeSlot?.end) {
      return res.status(400).json({ success: false, message: 'Date and time slot are required' });
    }

    const appointment = await Appointment.findById(req.params.id);

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (appointment.patient.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (!['pending', 'confirmed'].includes(appointment.status)) {
      return res.status(400).json({ success: false, message: 'Cannot reschedule this appointment' });
    }

    const doctorProfile = await Doctor.findOne({ user: appointment.doctor });
    const appointmentDate = new Date(date);

    if (!isSlotAvailable(doctorProfile, appointmentDate, timeSlot)) {
      return res.status(400).json({ success: false, message: 'Selected time slot is not available' });
    }

    appointment.date = appointmentDate;
    appointment.timeSlot = timeSlot;
    appointment.status = 'pending';
    await appointment.save();

    await createNotification({
      userId: appointment.doctor,
      type: 'appointment_rescheduled',
      title: 'Appointment Rescheduled',
      message: `${req.user.name} rescheduled appointment to ${appointmentDate.toDateString()} at ${timeSlot.start}`,
      relatedId: appointment._id,
      relatedModel: 'Appointment',
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('patient', 'name email phone')
      .populate('doctor', 'name email avatar');

    res.json({ success: true, message: 'Appointment rescheduled', appointment: populated });
  } catch (error) {
    next(error);
  }
};
