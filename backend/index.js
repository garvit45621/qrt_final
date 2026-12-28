import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { initDatabase } from './db.js';
import authRoutes from './routes/auth.js';
import assignmentRoutes from './routes/assignments.js';
import staffRoutes from './routes/staff.js';
import maintenanceRoutes from './routes/maintenance.js';
import { authenticateStaff, allowRoles } from './security/staffAccess.js';
import sosRoutes from './routes/sos.js';
import incidentRoutes from './routes/incidents.js';
import darkspotRoutes from './routes/darkspots.js';
import analyticsRoutes from './routes/analytics.js';
import communityRoutes from './routes/community.js';
import agnesRoutes from './routes/agnes.js';
import whatsappRoutes from './routes/whatsapp.js';
import contactsRoutes from './routes/contacts.js';
import feedbackRoutes from './routes/feedback.js';
import { initBaileysIfLinked } from './services/whatsappBaileysService.js';
import trackingRoutes from './routes/tracking.js';
import { attachTrackingSocket } from './services/sosTracking.js';

const app = express();
const PORT = process.env.PORT || 5005;
const HOST = process.env.HOST || '0.0.0.0';

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Initialize Database
await initDatabase();
initBaileysIfLinked();

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/sos', sosRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/darkspots', darkspotRoutes);
app.use('/api/posh', (req, res) => res.status(410).json({ error: 'This module has been removed' }));
app.use('/api/analytics', analyticsRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/agnes', agnesRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/whatsapp', authenticateStaff, allowRoles('superadmin'), whatsappRoutes);

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    service: 'Suraksha Campus Safety REST API Server',
    timestamp: new Date().toISOString(),
  });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[SERVER] Suraksha REST API Backend listening on ${HOST}:${PORT}`);
});
attachTrackingSocket(server);
