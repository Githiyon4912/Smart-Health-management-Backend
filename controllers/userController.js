import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';
import Notification from '../models/Notification.js';

export const getNotifications = async (req, res, next) => {
  try {
    const notifications = await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    const unreadCount = await Notification.countDocuments({ user: req.user._id, isRead: false });

    res.json({ success: true, notifications, unreadCount });
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    res.json({ success: true, notification });
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (error) {
    next(error);
  }
};

export const uploadTestReport = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const user = await User.findById(req.user._id);
    user.testReports.push({
      filename: req.file.filename,
      originalName: req.file.originalname,
      path: `/uploads/reports/${req.file.filename}`,
    });
    await user.save();

    res.status(201).json({
      success: true,
      message: 'Test report uploaded successfully',
      report: user.testReports[user.testReports.length - 1],
    });
  } catch (error) {
    next(error);
  }
};

export const getTestReports = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('testReports');
    res.json({ success: true, reports: user.testReports });
  } catch (error) {
    next(error);
  }
};

export const getMedicalHistory = async (req, res, next) => {
  try {
    const appointments = await Appointment.find({ patient: req.user._id })
      .populate('doctor', 'name email avatar')
      .sort({ date: -1 });

    const prescriptions = await Prescription.find({ patient: req.user._id })
      .populate('doctor', 'name email avatar speciality')
      .populate('appointment', 'date timeSlot status')
      .sort({ createdAt: -1 });

    const timeline = [
      ...appointments.map((a) => ({
        type: 'appointment',
        date: a.date,
        data: a,
      })),
      ...prescriptions.map((p) => ({
        type: 'prescription',
        date: p.createdAt,
        data: p,
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json({ success: true, timeline, appointments, prescriptions });
  } catch (error) {
    next(error);
  }
};

export const rateDoctor = async (req, res, next) => {
  try {
    const { doctorId, rating, comment } = req.body;

    if (!doctorId || !rating) {
      return res.status(400).json({ success: false, message: 'Doctor ID and rating are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });
    }

    const doctorUser = await User.findById(doctorId);
    if (!doctorUser || doctorUser.role !== 'doctor') {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    const completedAppointment = await Appointment.findOne({
      patient: req.user._id,
      doctor: doctorId,
      status: 'completed',
    });

    if (!completedAppointment) {
      return res.status(400).json({
        success: false,
        message: 'You can only review doctors after a completed appointment',
      });
    }

    const existingReview = doctorUser.reviews.find(
      (r) => r.patient.toString() === req.user._id.toString()
    );

    if (existingReview) {
      existingReview.rating = rating;
      existingReview.comment = comment || '';
    } else {
      doctorUser.reviews.push({ patient: req.user._id, rating, comment });
    }

    await doctorUser.save();

    const avgRating =
      doctorUser.reviews.reduce((sum, r) => sum + r.rating, 0) / doctorUser.reviews.length;

    await Doctor.findOneAndUpdate(
      { user: doctorId },
      { rating: Math.round(avgRating * 10) / 10, reviewCount: doctorUser.reviews.length }
    );

    res.json({ success: true, message: 'Review submitted successfully' });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const allowedFields = ['name', 'phone', 'avatar', 'dateOfBirth', 'gender', 'bloodGroup', 'address'];
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    }).select('-password -refreshToken');

    res.json({ success: true, message: 'Profile updated', user });
  } catch (error) {
    next(error);
  }
};
