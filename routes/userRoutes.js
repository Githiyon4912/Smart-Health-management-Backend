import express from 'express';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  uploadTestReport,
  getTestReports,
  getMedicalHistory,
  rateDoctor,
  updateProfile,
} from '../controllers/userController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import requireRole from '../middleware/roleMiddleware.js';
import upload from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(authMiddleware);

router.get('/notifications', getNotifications);
router.patch('/notifications/:id/read', markNotificationRead);
router.patch('/notifications/read-all', markAllNotificationsRead);
router.put('/profile', updateProfile);

router.post(
  '/test-reports',
  requireRole('patient'),
  upload.single('report'),
  uploadTestReport
);
router.get('/test-reports', requireRole('patient'), getTestReports);
router.get('/medical-history', requireRole('patient'), getMedicalHistory);
router.post('/rate-doctor', requireRole('patient'), rateDoctor);

export default router;
