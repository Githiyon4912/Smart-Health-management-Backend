import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import { createNotification } from '../utils/notificationHelper.js';

export const getAllUsers = async (req, res, next) => {
  try {
    const { role, search, isActive } = req.query;
    const filter = {};

    if (role) filter.role = role;
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const users = await User.find(filter)
      .select('-password -refreshToken -resetPasswordOTP')
      .sort({ createdAt: -1 });

    res.json({ success: true, users });
  } catch (error) {
    next(error);
  }
};

export const toggleUserStatus = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Cannot deactivate admin accounts' });
    }

    user.isActive = !user.isActive;
    await user.save();

    await createNotification({
      userId: user._id,
      type: 'account_deactivated',
      title: user.isActive ? 'Account Activated' : 'Account Deactivated',
      message: `Your account has been ${user.isActive ? 'activated' : 'deactivated'} by admin`,
      relatedId: user._id,
      relatedModel: 'User',
    });

    res.json({
      success: true,
      message: `User ${user.isActive ? 'activated' : 'deactivated'}`,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const approveDoctor = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user || user.role !== 'doctor') {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    user.isApproved = true;
    await user.save();

    await createNotification({
      userId: user._id,
      type: 'doctor_approved',
      title: 'Account Approved',
      message: 'Your doctor account has been approved by admin. You can now access all features.',
      relatedId: user._id,
      relatedModel: 'User',
    });

    res.json({ success: true, message: 'Doctor approved', user });
  } catch (error) {
    next(error);
  }
};

export const getPendingDoctors = async (req, res, next) => {
  try {
    const doctors = await User.find({ role: 'doctor', isApproved: false })
      .select('-password -refreshToken')
      .sort({ createdAt: -1 });

    const doctorProfiles = await Doctor.find({
      user: { $in: doctors.map((d) => d._id) },
    });

    const result = doctors.map((user) => ({
      ...user.toObject(),
      profile: doctorProfiles.find((p) => p.user.toString() === user._id.toString()),
    }));

    res.json({ success: true, doctors: result });
  } catch (error) {
    next(error);
  }
};

export const getAllAppointments = async (req, res, next) => {
  try {
    const { status, doctorId, date } = req.query;
    const filter = {};

    if (status) filter.status = status;
    if (doctorId) filter.doctor = doctorId;
    if (date) {
      const d = new Date(date);
      const start = new Date(d.setHours(0, 0, 0, 0));
      const end = new Date(d.setHours(23, 59, 59, 999));
      filter.date = { $gte: start, $lte: end };
    }

    const appointments = await Appointment.find(filter)
      .populate('patient', 'name email phone')
      .populate('doctor', 'name email avatar')
      .sort({ date: -1 });

    res.json({ success: true, appointments });
  } catch (error) {
    next(error);
  }
};

export const getAnalytics = async (req, res, next) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalPatients = await User.countDocuments({ role: 'patient' });
    const totalDoctors = await User.countDocuments({ role: 'doctor', isApproved: true });
    const totalAppointments = await Appointment.countDocuments();
    const pendingDoctors = await User.countDocuments({ role: 'doctor', isApproved: false });

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const appointmentsPerDay = await Appointment.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const mostBookedDoctors = await Appointment.aggregate([
      {
        $group: {
          _id: '$doctor',
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'doctorInfo',
        },
      },
      { $unwind: '$doctorInfo' },
      {
        $lookup: {
          from: 'doctors',
          localField: '_id',
          foreignField: 'user',
          as: 'doctorProfile',
        },
      },
      {
        $project: {
          doctorId: '$_id',
          name: '$doctorInfo.name',
          email: '$doctorInfo.email',
          count: 1,
          speciality: { $arrayElemAt: ['$doctorProfile.speciality', 0] },
        },
      },
    ]);

    const statusBreakdown = await Appointment.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    res.json({
      success: true,
      analytics: {
        totalUsers,
        totalPatients,
        totalDoctors,
        totalAppointments,
        pendingDoctors,
        appointmentsPerDay,
        mostBookedDoctors,
        statusBreakdown,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getRecentActivity = async (req, res, next) => {
  try {
    const recentAppointments = await Appointment.find()
      .populate('patient', 'name')
      .populate('doctor', 'name')
      .sort({ updatedAt: -1 })
      .limit(10);

    const recentUsers = await User.find()
      .select('name email role createdAt')
      .sort({ createdAt: -1 })
      .limit(5);

    const recentNotifications = await Notification.find()
      .populate('user', 'name role')
      .sort({ createdAt: -1 })
      .limit(10);

    const activity = [
      ...recentAppointments.map((a) => ({
        type: 'appointment',
        message: `${a.patient?.name} - ${a.status} appointment with Dr. ${a.doctor?.name}`,
        date: a.updatedAt,
      })),
      ...recentUsers.map((u) => ({
        type: 'registration',
        message: `New ${u.role} registered: ${u.name}`,
        date: u.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 15);

    res.json({ success: true, activity, recentNotifications });
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Cannot delete admin accounts' });
    }

    if (user.role === 'doctor') {
      await Doctor.findOneAndDelete({ user: user._id });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
};
