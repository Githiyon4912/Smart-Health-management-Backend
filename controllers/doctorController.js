import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';

export const getAllDoctors = async (req, res, next) => {
  try {
    const { search, speciality } = req.query;
    const filter = { role: 'doctor', isActive: true, isApproved: true };

    if (search) {
      filter.name = { $regex: search, $options: 'i' };
    }

    const users = await User.find(filter).select('-password -refreshToken');
    let doctors = await Doctor.find().populate('user', 'name email avatar phone');

    if (speciality) {
      doctors = doctors.filter((d) =>
        d.speciality.toLowerCase().includes(speciality.toLowerCase())
      );
    }

    if (search) {
      doctors = doctors.filter(
        (d) =>
          d.user?.name?.toLowerCase().includes(search.toLowerCase()) ||
          d.speciality.toLowerCase().includes(search.toLowerCase())
      );
    }

    res.json({ success: true, doctors });
  } catch (error) {
    next(error);
  }
};

export const getDoctorById = async (req, res, next) => {
  try {
    const doctor = await Doctor.findOne({ user: req.params.id }).populate(
      'user',
      'name email avatar phone reviews'
    );

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    const reviews = await User.findById(req.params.id).select('reviews').populate({
      path: 'reviews.patient',
      select: 'name avatar',
    });

    res.json({
      success: true,
      doctor: { ...doctor.toObject(), reviews: reviews?.reviews || [] },
    });
  } catch (error) {
    next(error);
  }
};

export const getDoctorAvailability = async (req, res, next) => {
  try {
    const doctor = await Doctor.findOne({ user: req.params.id });

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    const { date } = req.query;
    let bookedSlots = [];

    if (date) {
      const appointmentDate = new Date(date);
      const startOfDay = new Date(appointmentDate.setHours(0, 0, 0, 0));
      const endOfDay = new Date(appointmentDate.setHours(23, 59, 59, 999));

      const appointments = await Appointment.find({
        doctor: req.params.id,
        date: { $gte: startOfDay, $lte: endOfDay },
        status: { $in: ['pending', 'confirmed'] },
      });

      bookedSlots = appointments.map((a) => a.timeSlot);
    }

    res.json({
      success: true,
      availableDays: doctor.availableDays,
      bookedSlots,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAvailability = async (req, res, next) => {
  try {
    const { availableDays } = req.body;

    if (!availableDays || !Array.isArray(availableDays)) {
      return res.status(400).json({ success: false, message: 'Available days array is required' });
    }

    const doctor = await Doctor.findOneAndUpdate(
      { user: req.user._id },
      { availableDays },
      { new: true, runValidators: true }
    );

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found' });
    }

    res.json({ success: true, message: 'Availability updated', doctor });
  } catch (error) {
    next(error);
  }
};

export const updateDoctorProfile = async (req, res, next) => {
  try {
    const allowedFields = ['speciality', 'qualification', 'experience', 'bio', 'consultationFee', 'licenseNumber'];
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    const doctor = await Doctor.findOneAndUpdate({ user: req.user._id }, updates, {
      new: true,
      runValidators: true,
    }).populate('user', 'name email avatar phone');

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found' });
    }

    res.json({ success: true, message: 'Profile updated', doctor });
  } catch (error) {
    next(error);
  }
};

export const getDoctorDashboard = async (req, res, next) => {
  try {
    const doctorId = req.user._id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayAppointments = await Appointment.find({
      doctor: doctorId,
      date: { $gte: today, $lt: tomorrow },
      status: { $in: ['pending', 'confirmed'] },
    })
      .populate('patient', 'name email phone avatar')
      .sort({ 'timeSlot.start': 1 });

    const totalPatients = await Appointment.distinct('patient', { doctor: doctorId });

    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);

    const weeklyAppointments = await Appointment.aggregate([
      {
        $match: {
          doctor: doctorId,
          date: { $gte: weekAgo },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const pendingCount = await Appointment.countDocuments({
      doctor: doctorId,
      status: 'pending',
    });

    res.json({
      success: true,
      dashboard: {
        totalPatients: totalPatients.length,
        todayQueue: todayAppointments,
        weeklyAppointments,
        pendingAlerts: pendingCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getPatientHistory = async (req, res, next) => {
  try {
    const { patientId } = req.params;

    const hasAppointment = await Appointment.findOne({
      doctor: req.user._id,
      patient: patientId,
    });

    if (!hasAppointment) {
      return res.status(403).json({ success: false, message: 'No access to this patient history' });
    }

    const patient = await User.findById(patientId).select(
      'name email phone avatar dateOfBirth gender bloodGroup testReports'
    );

    const appointments = await Appointment.find({
      doctor: req.user._id,
      patient: patientId,
    }).sort({ date: -1 });

    const prescriptions = await Prescription.find({
      doctor: req.user._id,
      patient: patientId,
    }).sort({ createdAt: -1 });

    res.json({ success: true, patient, appointments, prescriptions });
  } catch (error) {
    next(error);
  }
};

export const getMyDoctorProfile = async (req, res, next) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id }).populate(
      'user',
      'name email avatar phone'
    );

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found' });
    }

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};
