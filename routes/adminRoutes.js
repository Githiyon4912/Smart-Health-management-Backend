import express from 'express';
import {
  getAllUsers,
  toggleUserStatus,
  approveDoctor,
  getPendingDoctors,
  getAllAppointments,
  getAnalytics,
  getRecentActivity,
  deleteUser,
} from '../controllers/adminController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import requireRole from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(authMiddleware, requireRole('admin'));

router.get('/users', getAllUsers);
router.patch('/users/:id/toggle-status', toggleUserStatus);
router.delete('/users/:id', deleteUser);
router.get('/doctors/pending', getPendingDoctors);
router.patch('/doctors/:id/approve', approveDoctor);
router.get('/appointments', getAllAppointments);
router.get('/analytics', getAnalytics);
router.get('/activity', getRecentActivity);

export default router;
