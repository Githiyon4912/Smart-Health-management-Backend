import express from 'express';
import {
  getAllDoctors,
  getDoctorById,
  getDoctorAvailability,
  updateAvailability,
  updateDoctorProfile,
  getDoctorDashboard,
  getPatientHistory,
  getMyDoctorProfile,
} from '../controllers/doctorController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import requireRole from '../middleware/roleMiddleware.js';

const router = express.Router();

router.get('/', getAllDoctors);
router.get('/profile/me', authMiddleware, requireRole('doctor'), getMyDoctorProfile);
router.get('/dashboard', authMiddleware, requireRole('doctor'), getDoctorDashboard);
router.put('/profile', authMiddleware, requireRole('doctor'), updateDoctorProfile);
router.put('/availability', authMiddleware, requireRole('doctor'), updateAvailability);
router.get('/patient/:patientId/history', authMiddleware, requireRole('doctor'), getPatientHistory);
router.get('/:id', getDoctorById);
router.get('/:id/availability', getDoctorAvailability);

export default router;
