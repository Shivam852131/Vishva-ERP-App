const express = require('express');
const College = require('../models/College');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const Fee = require('../models/Fee');
const Course = require('../models/Course');
const Notice = require('../models/Notice');
const PlatformSetting = require('../models/PlatformSetting');
const { protect } = require('../middleware/auth');
const { getDbHealth } = require('../config/db');
const { wrap } = require('../services/cacheService');

const router = express.Router();

// ─────────────────────────────────────────────────────────────
// WEBSITE CMS — public content for the landing/auth pages
// ─────────────────────────────────────────────────────────────
let websiteCache = { data: null, at: 0 };
const WEBSITE_CACHE_MS = 30 * 1000;

// @desc    Website content (landing page + auth pages + UI text overrides)
// @route   GET /api/public/website
// @access  Public
router.get('/website', async (req, res) => {
  try {
    if (websiteCache.data && Date.now() - websiteCache.at < WEBSITE_CACHE_MS) {
      return res.status(200).json({ success: true, ...websiteCache.data, cached: true });
    }
    // Hydrate (not .lean()) so schema defaults fill any missing website fields.
    const doc = await PlatformSetting.findOne({ key: 'platform' });
    const settings = doc ? doc.toObject() : new PlatformSetting().toObject();
    const payload = {
      website: settings.website || {},
      uiText: settings.uiText || {},
      branding: {
        siteName: settings.website?.branding?.siteName || settings.general?.platformName || 'Vishva ERP',
        logoUrl: settings.website?.branding?.logoUrl || settings.general?.logoUrl || '',
      },
    };
    websiteCache = { data: payload, at: Date.now() };
    res.status(200).json({ success: true, ...payload, cached: false });
  } catch (error) {
    console.error('Error in /api/public/website:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch website content' });
  }
});

// Used by the editor to invalidate the cache immediately after a save.
const invalidateWebsiteCache = () => { websiteCache = { data: null, at: 0 }; };
router.invalidateWebsiteCache = invalidateWebsiteCache;

// @desc    Branding for the caller's own college (portal name, colors, logo)
// @route   GET /api/public/college-branding
// @access  Private (any authenticated portal user)
router.get('/college-branding', protect, async (req, res) => {
  try {
    const college = await College.findById(req.user.collegeId)
      .select('name code logo theme')
      .lean();
    if (!college) return res.status(200).json({ success: true, branding: null });
    res.status(200).json({
      success: true,
      branding: {
        collegeId: String(college._id),
        name: college.name,
        code: college.code,
        logo: college.logo || '',
        theme: college.theme || {},
      },
    });
  } catch (error) {
    console.error('Error in /api/public/college-branding:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch college branding' });
  }
});

// @desc    Get live real-world overview for landing page and public telemetry
// @route   GET /api/public/live-overview
// @access  Public
router.get('/live-overview', async (req, res) => {
  try {
    const data = await wrap('public:live-overview', 15, async () => {
      const dbHealth = await getDbHealth();
      const isDbConnected = dbHealth.status === 'healthy';

      if (!isDbConnected) {
        return {
          success: true,
          isLive: false,
          message: 'Database offline or connecting',
          college: { name: 'Vishva ERP Institution', code: 'MAIN', city: 'Campus', state: '' },
          counts: { totalStudents: 0, totalFaculty: 0, totalColleges: 0, totalCourses: 0, totalAttendance: 0 },
          attendance: { rate: 0, markedToday: 0, presentToday: 0 },
          fees: { totalAmount: 0, paidAmount: 0, totalFormatted: '₹0', paidFormatted: '₹0', collectionRate: 0, feeRecords: 0 },
          recentNotices: [],
          departments: [],
          adminUser: { name: 'Administrator', role: 'admin' },
          system: { status: 'degraded' },
        };
      }

      // 1. Fetch Primary College (Active)
      const college = await College.findOne({ isActive: true }).select('name code city state email departments phone').lean();

      // 2. Aggregate Institutional Telemetry Counts
      const collegeFilter = college ? { collegeId: college._id } : {};

      const [
        totalStudents,
        totalFaculty,
        totalColleges,
        totalCourses,
        totalAttendance,
        feeAggregate,
        recentNotices,
      ] = await Promise.all([
        User.countDocuments({ ...collegeFilter, role: 'student', isActive: true }),
        User.countDocuments({ ...collegeFilter, role: 'faculty', isActive: true }),
        College.countDocuments({ isActive: true }),
        Course.countDocuments({ ...(college ? { collegeId: college._id } : {}), isActive: true }),
        Attendance.countDocuments(collegeFilter),
        Fee.aggregate([
          { $match: collegeFilter },
          {
            $group: {
              _id: null,
              totalAmount: { $sum: '$amount' },
              paidAmount: { $sum: '$paidAmount' },
              count: { $sum: 1 },
              paidCount: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
            },
          },
        ]),
        Notice.find({ ...(college ? { collegeId: college._id } : {}), isActive: true })
          .select('title content priority createdAt')
          .sort({ createdAt: -1 })
          .limit(3)
          .lean(),
      ]);

      // 3. Compute Real Attendance Rate
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const [todayMarked, todayPresent] = await Promise.all([
        Attendance.countDocuments({ ...collegeFilter, date: { $gte: startOfDay, $lte: endOfDay } }),
        Attendance.countDocuments({ ...collegeFilter, date: { $gte: startOfDay, $lte: endOfDay }, status: 'present' }),
      ]);

      let attendanceRate = 0;
      if (todayMarked > 0) {
        attendanceRate = Math.round((todayPresent / todayMarked) * 1000) / 10;
      } else if (totalAttendance > 0) {
        const overallPresent = await Attendance.countDocuments({ ...collegeFilter, status: 'present' });
        attendanceRate = Math.round((overallPresent / totalAttendance) * 1000) / 10;
      }

      // 4. Financials formatting
      const feeData = feeAggregate[0] || { totalAmount: 0, paidAmount: 0, count: 0, paidCount: 0 };
      const feeRate = feeData.totalAmount > 0
        ? Math.round((feeData.paidAmount / feeData.totalAmount) * 1000) / 10
        : 0;

      const formatINR = (val) => {
        const num = Number(val || 0);
        if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
        if (num >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
        return `₹${num.toLocaleString('en-IN')}`;
      };

      // Financial aggregates are masked unless the operator opts in explicitly.
      const exposeFinancials = /^(1|true|yes)$/i.test(String(process.env.PUBLIC_EXPOSE_FINANCIAL_METRICS || ''));

      // 5. Distinct Departments
      let departments = college?.departments || [];
      if (!departments.length) {
        departments = await User.distinct('department', { ...collegeFilter, role: 'student' });
      }

      return {
        success: true,
        isLive: true,
        college: college ? {
          name: college.name,
          code: college.code,
          city: college.city,
          state: college.state,
          departments,
        } : {
          name: 'Enterprise Campus Cloud',
          code: 'CAMPUS01',
          city: 'Academic Center',
          state: '',
          departments,
        },
        counts: {
          totalStudents,
          totalFaculty,
          totalColleges,
          totalCourses,
          totalAttendance,
        },
        attendance: {
          rate: attendanceRate || 0,
          markedToday: todayMarked,
          presentToday: todayPresent,
          totalRecords: totalAttendance,
        },
        fees: {
          // Institution revenue figures are only published when the operator
          // explicitly opts in (PUBLIC_EXPOSE_FINANCIAL_METRICS). They are
          // otherwise masked so that anonymous visitors cannot scrape the
          // college's collection rates.
          totalAmount: exposeFinancials ? feeData.totalAmount : null,
          paidAmount: exposeFinancials ? feeData.paidAmount : null,
          totalFormatted: exposeFinancials ? formatINR(feeData.totalAmount) : 'Restricted',
          paidFormatted: exposeFinancials ? formatINR(feeData.paidAmount) : 'Restricted',
          collectionRate: exposeFinancials ? feeRate : null,
          feeRecords: feeData.count,
        },
        recentNotices: (recentNotices || []).map((notice) => ({
          title: notice.title,
          priority: notice.priority,
          createdAt: notice.createdAt,
        })),
        departments: departments || [],
        adminConsole: {
          title: 'Institutional Workspace',
          role: 'College Administration',
        },
        system: {
          status: 'healthy',
        },
      };
    });

    res.status(200).json(data);
  } catch (error) {
    console.error('Error in /api/public/live-overview:', error);
    // Never leak internal error details to an anonymous caller.
    res.status(500).json({
      success: false,
      message: 'Failed to fetch public live overview',
    });
  }
});

module.exports = router;
