import PDFDocument from 'pdfkit';
import Prescription from '../models/Prescription.js';
import Appointment from '../models/Appointment.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import { createNotification } from '../utils/notificationHelper.js';

export const createPrescription = async (req, res, next) => {
  try {
    const { appointmentId, diagnosis, medicines, followUpNotes, followUpDate, vitalSigns } = req.body;

    if (!appointmentId || !diagnosis || !medicines?.length) {
      return res.status(400).json({
        success: false,
        message: 'Appointment ID, diagnosis, and medicines are required',
      });
    }

    const appointment = await Appointment.findById(appointmentId);

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (appointment.doctor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (!['confirmed', 'completed'].includes(appointment.status)) {
      return res.status(400).json({
        success: false,
        message: 'Can only prescribe for confirmed or completed appointments',
      });
    }

    const existing = await Prescription.findOne({ appointment: appointmentId });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Prescription already exists for this appointment' });
    }

    const prescription = await Prescription.create({
      appointment: appointmentId,
      patient: appointment.patient,
      doctor: req.user._id,
      diagnosis,
      medicines,
      followUpNotes,
      followUpDate,
      vitalSigns,
    });

    if (appointment.status !== 'completed') {
      appointment.status = 'completed';
      await appointment.save();
    }

    await createNotification({
      userId: appointment.patient,
      type: 'prescription_added',
      title: 'New Prescription',
      message: `Dr. ${req.user.name} has added a new prescription for you`,
      relatedId: prescription._id,
      relatedModel: 'Prescription',
    });

    const populated = await Prescription.findById(prescription._id)
      .populate('patient', 'name email')
      .populate('doctor', 'name email')
      .populate('appointment', 'date timeSlot');

    res.status(201).json({
      success: true,
      message: 'Prescription created',
      prescription: populated,
    });
  } catch (error) {
    next(error);
  }
};

export const getPrescriptions = async (req, res, next) => {
  try {
    const filter = {};

    if (req.user.role === 'patient') {
      filter.patient = req.user._id;
    } else if (req.user.role === 'doctor') {
      filter.doctor = req.user._id;
    }

    const prescriptions = await Prescription.find(filter)
      .populate('patient', 'name email avatar')
      .populate('doctor', 'name email avatar')
      .populate('appointment', 'date timeSlot status')
      .sort({ createdAt: -1 });

    res.json({ success: true, prescriptions });
  } catch (error) {
    next(error);
  }
};

export const getPrescriptionById = async (req, res, next) => {
  try {
    const prescription = await Prescription.findById(req.params.id)
      .populate('patient', 'name email phone dateOfBirth gender bloodGroup')
      .populate('doctor', 'name email')
      .populate('appointment', 'date timeSlot status');

    if (!prescription) {
      return res.status(404).json({ success: false, message: 'Prescription not found' });
    }

    const isAuthorized =
      prescription.patient._id.toString() === req.user._id.toString() ||
      prescription.doctor._id.toString() === req.user._id.toString() ||
      req.user.role === 'admin';

    if (!isAuthorized) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const doctorProfile = await Doctor.findOne({ user: prescription.doctor._id });

    res.json({
      success: true,
      prescription: { ...prescription.toObject(), doctorProfile },
    });
  } catch (error) {
    next(error);
  }
};

export const downloadPrescriptionPDF = async (req, res, next) => {
  try {
    const prescription = await Prescription.findById(req.params.id)
      .populate('patient', 'name email phone dateOfBirth gender bloodGroup')
      .populate('doctor', 'name email')
      .populate('appointment', 'date timeSlot');

    if (!prescription) {
      return res.status(404).json({ success: false, message: 'Prescription not found' });
    }

    const isAuthorized =
      prescription.patient._id.toString() === req.user._id.toString() ||
      prescription.doctor._id.toString() === req.user._id.toString() ||
      req.user.role === 'admin';

    if (!isAuthorized) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const doctorProfile = await Doctor.findOne({ user: prescription.doctor._id });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=prescription-${prescription._id}.pdf`
    );

    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);

    doc.fontSize(22).fillColor('#2563eb').text('Smart Health Management', { align: 'center' });
    doc.fontSize(14).fillColor('#000').text('Medical Prescription', { align: 'center' });
    doc.moveDown();

    doc.fontSize(10).text(`Date: ${new Date(prescription.createdAt).toLocaleDateString()}`);
    doc.moveDown();

    doc.fontSize(12).text('Doctor Information', { underline: true });
    doc.fontSize(10).text(`Dr. ${prescription.doctor.name}`);
    if (doctorProfile) {
      doc.text(`Speciality: ${doctorProfile.speciality}`);
      doc.text(`Qualification: ${doctorProfile.qualification || 'N/A'}`);
    }
    doc.moveDown();

    doc.fontSize(12).text('Patient Information', { underline: true });
    doc.fontSize(10).text(`Name: ${prescription.patient.name}`);
    doc.text(`Email: ${prescription.patient.email}`);
    if (prescription.patient.bloodGroup) doc.text(`Blood Group: ${prescription.patient.bloodGroup}`);
    doc.moveDown();

    doc.fontSize(12).text('Diagnosis', { underline: true });
    doc.fontSize(10).text(prescription.diagnosis);
    doc.moveDown();

    if (prescription.vitalSigns) {
      doc.fontSize(12).text('Vital Signs', { underline: true });
      const vs = prescription.vitalSigns;
      if (vs.bloodPressure) doc.fontSize(10).text(`BP: ${vs.bloodPressure}`);
      if (vs.heartRate) doc.text(`Heart Rate: ${vs.heartRate}`);
      if (vs.temperature) doc.text(`Temperature: ${vs.temperature}`);
      if (vs.weight) doc.text(`Weight: ${vs.weight}`);
      doc.moveDown();
    }

    doc.fontSize(12).text('Medicines', { underline: true });
    prescription.medicines.forEach((med, i) => {
      doc.fontSize(10).text(`${i + 1}. ${med.name}`);
      doc.text(`   Dosage: ${med.dosage} | Frequency: ${med.frequency} | Duration: ${med.duration}`);
      if (med.instructions) doc.text(`   Instructions: ${med.instructions}`);
    });
    doc.moveDown();

    if (prescription.followUpNotes) {
      doc.fontSize(12).text('Follow-up Notes', { underline: true });
      doc.fontSize(10).text(prescription.followUpNotes);
      doc.moveDown();
    }

    if (prescription.followUpDate) {
      doc.fontSize(10).text(`Follow-up Date: ${new Date(prescription.followUpDate).toLocaleDateString()}`);
    }

    doc.moveDown(2);
    doc.fontSize(10).text('_________________________');
    doc.text(`Dr. ${prescription.doctor.name}`);

    doc.end();
  } catch (error) {
    next(error);
  }
};
