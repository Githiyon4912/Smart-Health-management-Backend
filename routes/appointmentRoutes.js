import express from 'express';
import {
  bookAppointment,
  getMyAppointments,
  getAppointmentById,
  updateAppointmentStatus,
  rescheduleAppointment,
} from '../controllers/appointmentController.js';
import {
  createPrescription,
  getPrescriptions,
  getPrescriptionById,
  downloadPrescriptionPDF,
} from '../controllers/prescriptionController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import requireRole from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(authMiddleware);

router.post('/prescriptions', requireRole('doctor'), createPrescription);
router.get('/prescriptions/list', getPrescriptions);
router.get('/prescriptions/:id/pdf', downloadPrescriptionPDF);
router.get('/prescriptions/:id', getPrescriptionById);

router.post('/', requireRole('patient'), bookAppointment);
router.get('/', getMyAppointments);
router.patch('/:id/status', updateAppointmentStatus);
router.patch('/:id/reschedule', requireRole('patient'), rescheduleAppointment);
router.get('/:id', getAppointmentById);

export default router;
