import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import companiesRoutes from './routes/companies.js';
import modulesRoutes from './routes/modules.js';
import accountsRoutes from './routes/accounts.js';
import categoriesRoutes from './routes/categories.js';
import contactsRoutes from './routes/contacts.js';
import rentalsRoutes from './routes/rentals.js';
import propertiesRoutes from './routes/properties.js';
import jobsRoutes from './routes/jobs.js';
import transactionsRoutes from './routes/transactions.js';
import attachmentsRoutes from './routes/attachments.js';
import dashboardRoutes from './routes/dashboard.js';
import reportsRoutes from './routes/reports.js';
import advancedReportsRoutes from './routes/advancedReports.js';
import recurringTemplatesRoutes from './routes/recurringTemplates.js';
import usersRoutes from './routes/users.js';
import scaffoldingRoutes from './routes/scaffolding.js';
import settingsRoutes from './routes/settings.js';
import publicBrandingRoutes from './routes/publicBranding.js';
import importExportRoutes from './routes/importExport.js';
import { authMiddleware } from './middleware/auth.js';
import { requireArea } from './middleware/accessScope.js';
import { companyContextMiddleware } from './middleware/companyContext.js';
import { requireMethodPermission } from './middleware/permissions.js';

dotenv.config();

const app = express();

const corsOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((origin) => origin.trim())
  : '*';

app.use(
  cors({
    origin: corsOrigins,
    credentials: corsOrigins !== '*',
  })
);
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ name: 'Flussio API', status: 'ok' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicBrandingRoutes);
app.use('/api/companies', authMiddleware, companiesRoutes);
app.use('/api/modules', authMiddleware, modulesRoutes);

const financeArea = [authMiddleware, companyContextMiddleware, requireArea('finance')];
app.use('/api/accounts', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), accountsRoutes);
app.use('/api/categories', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), categoriesRoutes);
app.use('/api/contacts', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), contactsRoutes);
app.use('/api/rentals', authMiddleware, companyContextMiddleware, requireArea('real_estate'), requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write' }), rentalsRoutes);
app.use('/api/properties', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), propertiesRoutes);
app.use('/api/jobs', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), jobsRoutes);
app.use('/api/transactions', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', DELETE: 'delete_sensitive' }), transactionsRoutes);
app.use('/api/attachments', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', DELETE: 'delete_sensitive' }), attachmentsRoutes);
app.use('/api/dashboard', financeArea, requireMethodPermission({ GET: 'read', POST: 'read' }), dashboardRoutes);
app.use('/api/reports', financeArea, requireMethodPermission({ GET: 'read' }), reportsRoutes);
app.use('/api/reports/advanced', financeArea, requireMethodPermission({ GET: 'read', POST: 'read' }), advancedReportsRoutes);
app.use('/api/recurring-templates', financeArea, requireMethodPermission({ GET: 'read', POST: 'write', PUT: 'write', PATCH: 'delete_sensitive', DELETE: 'delete_sensitive' }), recurringTemplatesRoutes);
app.use('/api/users', authMiddleware, companyContextMiddleware, usersRoutes);
app.use('/api/scaffolding', authMiddleware, companyContextMiddleware, requireMethodPermission({ GET: 'read' }), scaffoldingRoutes);
app.use('/api/settings', authMiddleware, companyContextMiddleware, requireMethodPermission({ GET: 'read' }), settingsRoutes);
app.use('/api/import', financeArea, importExportRoutes);
app.use('/api/export', financeArea, importExportRoutes);

app.use((req, res) => {
  res.status(404).json({ error_code: 'NOT_FOUND' });
});

export default app;
