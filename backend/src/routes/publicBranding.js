import fs from 'fs/promises';
import path from 'path';
import express from 'express';
import { sendError } from '../utils/httpErrors.js';
import { safeFileName } from '../utils/multipart.js';
import { DEFAULT_BRANDING } from '../utils/defaultBranding.js';

export const createPublicBrandingRouter = ({ uploadsRoot = path.resolve(process.cwd(), 'uploads') } = {}) => {
const router = express.Router();

const metadataFileName = 'branding.json';
const iconVariantNames = ['favicon', 'apple_touch_icon', 'icon_192', 'icon_512'];
const iconMimeType = variant => variant.mime_type || ({ '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' }[path.extname(variant.file_name).toLowerCase()]) || null;

const getBrandingDir = (companyId) => path.join(uploadsRoot, `company_${companyId}`, 'branding');
const getMetadataPath = (companyId) => path.join(getBrandingDir(companyId), metadataFileName);

const normalizeBrandingMeta = (raw) => {
  if (!raw) return { logo: null, icons: null };
  if (raw.logo || raw.icons) {
    return { logo: raw.logo || null, icons: raw.icons || null };
  }

  if (raw.file_name) {
    return {
      logo: {
        file_name: raw.file_name,
        mime_type: raw.mime_type,
        size: raw.size,
        updated_at: raw.updated_at,
      },
      icons: null,
    };
  }

  return { logo: null, icons: null };
};

const readBrandingMeta = async (companyId) => {
  try {
    const raw = await fs.readFile(getMetadataPath(companyId), 'utf8');
    return normalizeBrandingMeta(JSON.parse(raw));
  } catch (error) {
    if (error.code === 'ENOENT') return { logo: null, icons: null };
    throw error;
  }
};

const resolvePublicCompanyId = (req) => {
  const queryId = Number.parseInt(req.query.company_id, 10);
  const configured = Number.parseInt(process.env.PUBLIC_BRANDING_COMPANY_ID || '1', 10);
  const companyId = Number.isInteger(queryId) && queryId > 0 ? queryId : configured;
  return Number.isInteger(companyId) && companyId > 0 ? companyId : 1;
};

const toPublicIconSummary = async (icons, companyId) => {
  const updatedAt = icons?.updated_at || null;
  const cacheSuffix = updatedAt ? `&v=${encodeURIComponent(updatedAt)}` : '';
  const available = new Set((await Promise.all(iconVariantNames.map(async key => {
    const fileName = icons?.variants?.[key]?.file_name;
    if (!fileName) return null;
    try { return (await fs.stat(path.join(getBrandingDir(companyId), fileName))).isFile() ? key : null; }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }))).filter(Boolean));
  const variants = Object.fromEntries(iconVariantNames.map(key => {
    const variant = icons?.variants?.[key];
    if (!available.has(key)) return [key, { mode: 'default', file_name: null, ...DEFAULT_BRANDING.variants[key] }];
    const route = key === 'apple_touch_icon' ? 'apple-touch-icon' : key;
    const mimeType = iconMimeType(variant);
    const dimensions = variant.dimensions || icons?.dimensions;
    const sizes = Number.isInteger(dimensions?.width) && dimensions.width > 0 && Number.isInteger(dimensions?.height) && dimensions.height > 0
      ? `${dimensions.width}x${dimensions.height}` : null;
    return [key, {
      mode: 'file', file_name: variant.file_name, mime_type: mimeType,
      ...(sizes ? { sizes } : {}),
      url: `/api/public/branding/icons/${route}?company_id=${companyId}${cacheSuffix}`,
    }];
  }));

  return {
    has_custom: Boolean(icons?.source?.file_name || iconVariantNames.some(key => icons?.variants?.[key]?.file_name)),
    source_file_name: icons?.source?.file_name || icons?.variants?.favicon?.file_name || null,
    source_mime_type: icons?.source?.mime_type || icons?.variants?.favicon?.mime_type || null,
    updated_at: updatedAt,
    variants,
  };
};

router.get('/branding', async (req, res) => {
  try {
    const companyId = resolvePublicCompanyId(req);
    const meta = await readBrandingMeta(companyId);
    const icons = await toPublicIconSummary(meta?.icons || null, companyId);
    res.setHeader('Cache-Control', 'no-cache');
    return res.json({
      company_id: companyId,
      icons,
      manifest_url: `/api/public/branding/manifest.webmanifest?company_id=${companyId}${icons.updated_at ? `&v=${encodeURIComponent(icons.updated_at)}` : ''}`,
    });
  } catch (error) {
    console.error(error);
    return sendError(res, 500, 'SERVER_ERROR', 'Errore server.');
  }
});

router.get('/branding/icons/:variant', async (req, res) => {
  try {
    const companyId = resolvePublicCompanyId(req);
    const variantKey = req.params.variant === 'apple-touch-icon' ? 'apple_touch_icon' : req.params.variant;
    if (!iconVariantNames.includes(variantKey)) {
      return sendError(res, 404, 'NOT_FOUND', 'Icona non trovata.');
    }

    const meta = await readBrandingMeta(companyId);
    const variant = meta?.icons?.variants?.[variantKey];
    if (!variant?.file_name) {
      return res.redirect(302, DEFAULT_BRANDING.variants[variantKey].url);
    }

    const fullPath = path.join(getBrandingDir(companyId), variant.file_name);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Type', iconMimeType(variant) || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName(variant.file_name)}"`);
    return res.sendFile(fullPath, error => {
      if (!error || res.headersSent) return;
      if (error.code === 'ENOENT') {
        res.setHeader('Cache-Control', 'no-cache');
        res.removeHeader('Content-Disposition');
        res.removeHeader('Content-Type');
        res.redirect(302, DEFAULT_BRANDING.variants[variantKey].url);
        return;
      }
      sendError(res, 500, 'SERVER_ERROR', 'Errore server.');
    });
  } catch (error) {
    console.error(error);
    if (error.code === 'ENOENT') return sendError(res, 404, 'NOT_FOUND', 'Icona non trovata.');
    return sendError(res, 500, 'SERVER_ERROR', 'Errore server.');
  }
});

router.get('/branding/manifest.webmanifest', async (req, res) => {
  try {
    const companyId = resolvePublicCompanyId(req);
    const meta = await readBrandingMeta(companyId);
    const icons = await toPublicIconSummary(meta?.icons || null, companyId);
    const manifestIcons = ['icon_192', 'icon_512'].map(key => {
      const variant = icons.variants[key];
      return { src: variant.url, ...(variant.sizes ? { sizes: variant.sizes } : {}), ...(variant.mime_type ? { type: variant.mime_type } : {}), purpose: 'any' };
    });

    res.setHeader('Content-Type', 'application/manifest+json');
    res.setHeader('Cache-Control', 'no-cache');
    return res.json({
      name: 'Flussio',
      short_name: 'Flussio',
      start_url: '/',
      display: 'standalone',
      background_color: DEFAULT_BRANDING.backgroundColor,
      theme_color: DEFAULT_BRANDING.themeColor,
      icons: manifestIcons,
    });
  } catch (error) {
    console.error(error);
    return sendError(res, 500, 'SERVER_ERROR', 'Errore server.');
  }
});

return router;
};

export default createPublicBrandingRouter();
