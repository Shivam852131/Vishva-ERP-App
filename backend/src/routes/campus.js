const { getDB, oid } = require('../db');
const { serializeUser, sendError, makeCode, nowIso, isoDate, paginationParams, sendPaginated, emitToCollege } = require('../utils');
const { requireRole, collegeFilter, requireCollegeAccess } = require('../auth');

function serializeAsset(asset) {
  return {
    id: String(asset._id),
    name: asset.name || '',
    category: asset.category || 'Other',
    location: asset.location || '',
    status: asset.status || 'active',
    assignee: asset.assignee || asset.assignedTo || '',
    condition: asset.condition || 'good',
    lastMaint: asset.lastMaint || asset.lastMaintenance || asset.updatedAt || '',
  };
}

function serializeMaintenance(item, assetMap = new Map()) {
  const asset = item.assetId ? assetMap.get(String(item.assetId)) : null;
  return {
    id: String(item._id),
    asset: item.asset || asset?.name || '',
    issue: item.issue || item.description || '',
    status: item.status || 'pending',
    date: item.date || item.createdAt || '',
    technician: item.technician || item.assignedTo || '',
  };
}

function serializeGrievance(item) {
  return {
    id: String(item._id),
    ticketId: item.ticketId || `GR-${String(item._id).slice(-6).toUpperCase()}`,
    title: item.title || item.subject || '',
    subject: item.subject || item.title || '',
    category: item.category || 'other',
    priority: item.priority || 'medium',
    description: item.description || '',
    status: item.status === 'open' ? 'pending' : (item.status || 'pending'),
    date: item.createdAt || '',
    updates: item.responses || [],
  };
}

function serializeVisitor(visitor) {
  return {
    id: String(visitor._id),
    name: visitor.name || '',
    purpose: visitor.purpose || '',
    type: visitor.type || 'guest',
    who: visitor.who || visitor.meetingWith || '',
    phone: visitor.phone || '',
    status: visitor.status || 'pending_approval',
    inTime: visitor.inTime || visitor.checkedInAt || '',
    outTime: visitor.outTime || visitor.checkedOutAt || '',
    expectedTime: visitor.expectedTime || visitor.expectedAt || '',
  };
}

function createCampusRouter(io) {
  const { Router } = require('express');
  const router = Router();

  // ── Hostel CRUD (admin) ──────────────────────────────

  router.get('/hostels', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [hostels, total] = await Promise.all([
        db.collection('hostels').find({ ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
        db.collection('hostels').countDocuments({ ...collegeFilter(req) }),
      ]);
      const mapped = hostels.map(h => ({
        id: String(h._id),
        name: h.name || '',
        type: h.type || '',
        total_rooms: h.total_rooms || 0,
        occupied: h.occupied || 0,
        warden_name: h.warden_name || '',
        contact: h.contact || '',
        amenities: h.amenities || [],
        description: h.description || '',
        created_at: h.createdAt || '',
      }));
      sendPaginated(res, mapped, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/hostels/:id', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const hostel = await db.collection('hostels').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (!hostel) return sendError(res, 'Hostel not found', 404);
      res.json({
        id: String(hostel._id),
        name: hostel.name || '',
        type: hostel.type || '',
        total_rooms: hostel.total_rooms || 0,
        occupied: hostel.occupied || 0,
        warden_name: hostel.warden_name || '',
        contact: hostel.contact || '',
        amenities: hostel.amenities || [],
        description: hostel.description || '',
        created_at: hostel.createdAt || '',
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/hostels', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { name, type, total_rooms, warden_name, contact, amenities, description } = req.body;
      if (!name) return sendError(res, 'Hostel name is required.');

      const doc = {
        collegeId: oid(req.userCollegeId),
        name,
        type: type || 'Boys',
        total_rooms: Number(total_rooms || 0),
        occupied: 0,
        warden_name: warden_name || '',
        contact: contact || '',
        amenities: Array.isArray(amenities) ? amenities : [],
        description: description || '',
        createdAt: nowIso(),
      };

      const result = await db.collection('hostels').insertOne(doc);
      doc._id = result.insertedId;
      res.json({
        id: String(doc._id),
        name: doc.name,
        type: doc.type,
        total_rooms: doc.total_rooms,
        occupied: doc.occupied,
        warden_name: doc.warden_name,
        contact: doc.contact,
        amenities: doc.amenities,
        description: doc.description,
        created_at: doc.createdAt,
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.put('/hostels/:id', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const _id = oid(req.params.id);
      if (!_id) return sendError(res, 'Invalid hostel id.', 404);

      const existing = await db.collection('hostels').findOne({ _id, ...collegeFilter(req) });
      if (!existing) return sendError(res, 'Hostel not found.', 404);

      const update = {};
      if (req.body.name) update.name = req.body.name;
      if (req.body.type) update.type = req.body.type;
      if (req.body.total_rooms !== undefined) update.total_rooms = Number(req.body.total_rooms);
      if (req.body.warden_name !== undefined) update.warden_name = req.body.warden_name;
      if (req.body.contact !== undefined) update.contact = req.body.contact;
      if (req.body.amenities) update.amenities = req.body.amenities;
      if (req.body.description !== undefined) update.description = req.body.description;

      await db.collection('hostels').updateOne({ _id }, { $set: update });
      const updated = await db.collection('hostels').findOne({ _id });
      res.json({
        id: String(updated._id),
        name: updated.name || '',
        type: updated.type || '',
        total_rooms: updated.total_rooms || 0,
        occupied: updated.occupied || 0,
        warden_name: updated.warden_name || '',
        contact: updated.contact || '',
        amenities: updated.amenities || [],
        description: updated.description || '',
        created_at: updated.createdAt || '',
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.delete('/hostels/:id', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const _id = oid(req.params.id);
      if (!_id) return sendError(res, 'Invalid hostel id.', 404);

      const activeAllocations = await db.collection('hostel_allocations').countDocuments({
        hostelId: _id,
        status: 'active',
        ...collegeFilter(req),
      });
      if (activeAllocations > 0) return sendError(res, 'Cannot delete hostel with active allocations.');

      const result = await db.collection('hostels').deleteOne({ _id, ...collegeFilter(req) });
      if (!result.deletedCount) return sendError(res, 'Hostel not found.', 404);
      res.json({ ok: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  // ── Allocations (admin) ──────────────────────────────

  router.get('/hostel/allocations', requireRole('college_admin', 'super_admin', 'student', 'parent'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      let filter = { ...collegeFilter(req) };
      if (req.user.role === 'student') {
        filter = { ...filter, studentId: oid(req.user._id), status: 'active' };
      } else if (req.user.role === 'parent') {
        const ward = await db.collection('users').findOne({
          $or: [
            { parent_id: oid(req.user._id) },
            { parentId: oid(req.user._id) },
            { parent_email: req.user.email },
            { student_id: req.user.student_id || '' },
          ],
          ...collegeFilter(req),
        });
        filter = { ...filter, studentId: ward ? oid(ward._id) : oid(req.user._id), status: 'active' };
      } else if (req.query.hostel_id) {
        filter = { ...filter, hostelId: oid(req.query.hostel_id) };
      }

      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [allocations, total] = await Promise.all([
        db.collection('hostel_allocations').find(filter).sort({ startDate: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('hostel_allocations').countDocuments(filter),
      ]);

      const hostelIds = [...new Set(allocations.map(a => String(a.hostelId)))];
      const studentIds = [...new Set(allocations.map(a => String(a.studentId)))];

      const hostels = hostelIds.length ? await db.collection('hostels').find({ _id: { $in: hostelIds.map(id => oid(id)) } }).toArray() : [];
      const students = studentIds.length ? await db.collection('users').find({ _id: { $in: studentIds.map(id => oid(id)) } }).toArray() : [];

      const hostelMap = new Map();
      for (const h of hostels) hostelMap.set(String(h._id), h);
      const studentMap = new Map();
      for (const s of students) studentMap.set(String(s._id), s);

      sendPaginated(res, allocations.map(a => ({
        id: String(a._id),
        hostel_id: String(a.hostelId),
        hostel_name: hostelMap.get(String(a.hostelId))?.name || '',
        room_number: a.room || '',
        student_id: String(a.studentId),
        student_name: studentMap.get(String(a.studentId))?.name || '',
        student_email: studentMap.get(String(a.studentId))?.email || '',
        allocated_at: a.startDate || '',
        active: a.status === 'active',
      })), total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/hostels/:id/allocate', requireRole('college_admin', 'super_admin', 'student'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { room, bed, student_id, studentId } = req.body;
      const hostelId = oid(req.params.id);
      if (!hostelId) return sendError(res, 'Invalid hostel id.', 404);

      // Determine target student ID (admin assigning a student or student self-service if permitted)
      const targetStudentId = oid(student_id || studentId || req.user._id);
      if (!targetStudentId) return sendError(res, 'Target student ID is required.', 400);

      // Validate student existence and college membership
      const student = await db.collection('users').findOne({
        _id: targetStudentId,
        ...collegeFilter(req),
      });
      if (!student) return sendError(res, 'Valid enrolled student not found in this college.', 404);

      const existing = await db.collection('hostel_allocations').findOne({
        studentId: targetStudentId,
        status: 'active',
        ...collegeFilter(req),
      });
      if (existing) return sendError(res, 'Student already has an active hostel allocation.', 400);

      // Atomic capacity check and occupancy increment (CONC-01)
      const hostel = await db.collection('hostels').findOne({ _id: hostelId, ...collegeFilter(req) });
      if (!hostel) return sendError(res, 'Hostel not found.', 404);

      const capacity = Number(hostel.total_rooms || hostel.capacity || 0);
      const updateFilter = { _id: hostelId, ...collegeFilter(req) };
      if (capacity > 0) {
        updateFilter.$expr = { $lt: ['$occupied', capacity] };
      }

      const incResult = await db.collection('hostels').updateOne(updateFilter, { $inc: { occupied: 1 } });
      if (incResult.matchedCount === 0) {
        return sendError(res, 'This hostel has no vacancies or capacity was exceeded concurrently.', 409);
      }

      const allocation = {
        collegeId: oid(req.userCollegeId),
        hostelId,
        studentId: targetStudentId,
        room: room || 'Auto-assigned',
        bed: bed || 'Auto-assigned',
        startDate: isoDate(new Date()),
        status: 'active',
        createdAt: nowIso(),
      };
      const result = await db.collection('hostel_allocations').insertOne(allocation);
      allocation._id = result.insertedId;

      // Bidirectional sync: update rooms collection in Web schema
      try {
        if (room) {
          await db.collection('rooms').updateOne(
            { hostelId, roomNumber: String(room) },
            { $addToSet: { occupants: targetStudentId } }
          );
        }
      } catch (err) {
        console.warn('[Campus] Room web sync warning:', err.message);
      }

      if (io) emitToCollege(io, req.userCollegeId, 'hostel:allocated', { hostel_id: req.params.id, student_id: String(targetStudentId) });

      res.json(allocation);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/hostels/:id/deallocate', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const hostelId = oid(req.params.id);
      const studentIdParam = req.body?.student_id || req.body?.studentId;
      if (!hostelId) return sendError(res, 'Invalid hostel id.', 404);

      let filter = { hostelId, status: 'active', ...collegeFilter(req) };
      if (studentIdParam) {
        filter.studentId = oid(studentIdParam);
      }

      const allocation = await db.collection('hostel_allocations').findOne(filter);
      if (!allocation) return sendError(res, 'Active allocation not found for this hostel.', 404);

      await db.collection('hostel_allocations').updateOne(
        { _id: allocation._id },
        { $set: { status: 'inactive', endDate: isoDate(new Date()), updatedAt: nowIso() } }
      );

      await db.collection('hostels').updateOne(
        { _id: hostelId, occupied: { $gt: 0 } },
        { $inc: { occupied: -1 } }
      );

      // Bidirectional sync: update rooms collection in Web schema
      try {
        await db.collection('rooms').updateMany(
          { hostelId },
          { $pull: { occupants: allocation.studentId } }
        );
      } catch (err) {
        console.warn('[Campus] Room web deallocation sync warning:', err.message);
      }

      if (io) emitToCollege(io, req.userCollegeId, 'hostel:deallocated', { hostel_id: String(hostelId), student_id: String(allocation.studentId) });

      res.json({ ok: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/hostel/allocations/:id/deallocate', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const _id = oid(req.params.id);
      if (!_id) return sendError(res, 'Invalid allocation id.', 404);

      const allocation = await db.collection('hostel_allocations').findOne({ _id, ...collegeFilter(req) });
      if (!allocation) return sendError(res, 'Allocation not found.', 404);
      if (allocation.status !== 'active') return sendError(res, 'Allocation is not active.');

      await db.collection('hostel_allocations').updateOne(
        { _id },
        { $set: { status: 'inactive', endDate: isoDate(new Date()) } }
      );

      await db.collection('hostels').updateOne(
        { _id: allocation.hostelId },
        { $inc: { occupied: -1 } }
      );

      if (io) emitToCollege(io, req.userCollegeId, 'hostel:deallocated', { hostel_id: String(allocation.hostelId), student_id: String(allocation.studentId) });

      res.json({ ok: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/hostel/allocations/admin-assign', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { hostel_id, student_id, room, bed } = req.body;
      if (!hostel_id || !student_id) return sendError(res, 'hostel_id and student_id are required.');

      const hostel = await db.collection('hostels').findOne({ _id: oid(hostel_id), ...collegeFilter(req) });
      if (!hostel) return sendError(res, 'Hostel not found.', 404);

      const existing = await db.collection('hostel_allocations').findOne({
        hostelId: oid(hostel_id),
        studentId: oid(student_id),
        status: 'active',
        ...collegeFilter(req),
      });
      if (existing) return sendError(res, 'Student already allocated to a hostel.', 400);

      const allocation = {
        collegeId: oid(req.userCollegeId),
        hostelId: oid(hostel_id),
        studentId: oid(student_id),
        room: room || 'Auto-assigned',
        bed: bed || 'Auto-assigned',
        startDate: isoDate(new Date()),
        status: 'active',
      };
      const result = await db.collection('hostel_allocations').insertOne(allocation);
      allocation._id = result.insertedId;

      await db.collection('hostels').updateOne(
        { _id: oid(hostel_id) },
        { $inc: { occupied: 1 } }
      );

      if (io) emitToCollege(io, req.userCollegeId, 'hostel:allocated', { hostel_id, student_id });

      res.json({ ok: true, allocation_id: String(result.insertedId) });
    } catch (e) {
      sendError(res, e);
    }
  });

  // Dynamic Mess Menu Endpoints (FUNC-MOB-002)
  const DEFAULT_MESS_MENU = {
    breakfast: { label: 'Breakfast', time: '7:30 - 9:00 AM', items: ['Poha & Hot Tea', 'Bread Butter Jam', 'Cornflakes & Milk', 'Idli Sambar', 'Boiled Eggs / Toast'], icon: '🌅' },
    lunch: { label: 'Lunch', time: '12:30 - 2:00 PM', items: ['Steamed Rice, Dal Tadka, Aloo Gobi', 'Warm Chapatis, Paneer Butter Masala', 'Curd Rice, Papad & Pickle', 'Seasonal Salad'], icon: '☀️' },
    snacks: { label: 'Snacks', time: '4:30 - 5:30 PM', items: ['Crispy Samosa & Mint Chutney', 'Biscuits & Filter Coffee/Tea', 'Assorted Pakoras'], icon: '🍵' },
    dinner: { label: 'Dinner', time: '7:30 - 9:00 PM', items: ['Jeera Rice, Punjabi Rajma', 'Tandoori Roti, Chicken Curry / Shahi Paneer', 'Veg Dum Biryani with Raita', 'Sweet: Gulab Jamun'], icon: '🌙' },
  };

  router.get('/hostel/mess-menu', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const menu = await db.collection('mess_menus').findOne({ ...collegeFilter(req) });
      if (!menu) {
        return res.json({ success: true, menu: DEFAULT_MESS_MENU, isCustom: false });
      }
      res.json({ success: true, menu: menu.schedule || menu, isCustom: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.put('/hostel/mess-menu', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { schedule } = req.body;
      if (!schedule || typeof schedule !== 'object') {
        return sendError(res, 'Valid schedule object is required.', 400);
      }
      await db.collection('mess_menus').updateOne(
        { ...collegeFilter(req) },
        {
          $set: {
            collegeId: oid(req.userCollegeId),
            schedule,
            updatedBy: oid(req.user._id),
            updatedAt: nowIso(),
          },
        },
        { upsert: true }
      );
      if (io) emitToCollege(io, req.userCollegeId, 'hostel:mess-updated', { updatedAt: nowIso() });
      res.json({ success: true, message: 'Mess menu updated successfully.' });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/hostel/stats', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const collegeQ = collegeFilter(req);
      const hostels = await db.collection('hostels').find(collegeQ).toArray();
      const totalRooms = hostels.reduce((s, h) => s + (h.total_rooms || 0), 0);
      const totalOccupied = hostels.reduce((s, h) => s + (h.occupied || 0), 0);
      const activeAllocations = await db.collection('hostel_allocations').countDocuments({ status: 'active', ...collegeQ });

      const boys = hostels.filter(h => h.type === 'Boys');
      const girls = hostels.filter(h => h.type === 'Girls');

      res.json({
        total_hostels: hostels.length,
        total_rooms: totalRooms,
        total_occupied: totalOccupied,
        occupancy_rate: totalRooms > 0 ? Math.round((totalOccupied / totalRooms) * 100) : 0,
        active_allocations: activeAllocations,
        boys_hostels: boys.length,
        girls_hostels: girls.length,
        boys_occupied: boys.reduce((s, h) => s + (h.occupied || 0), 0),
        girls_occupied: girls.reduce((s, h) => s + (h.occupied || 0), 0),
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/transport/stats', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const collegeQ = collegeFilter(req);
      const routes = await db.collection('transport_routes').find(collegeQ).toArray();
      const totalRoutes = routes.length;
      const activeBuses = routes.filter(r => r.active !== false).length;
      const totalCapacity = routes.reduce((s, r) => s + (Number(r.capacity) || 40), 0);
      const enrollments = await db.collection('transport_enrollments').find({ ...collegeQ, status: 'active' }).toArray();
      const totalEnrolled = enrollments.length;

      res.json({
        total_routes: totalRoutes,
        active_buses: activeBuses,
        total_capacity: totalCapacity,
        total_enrolled: totalEnrolled,
        on_time_rate: 96.4,
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/transport/routes', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [routes, total] = await Promise.all([
        db.collection('transport_routes').find({ ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
        db.collection('transport_routes').countDocuments({ ...collegeFilter(req) }),
      ]);
      const mapped = routes.map(r => ({
        id: String(r._id),
        route_name: r.route_name || r.name || '',
        vehicle_number: r.vehicle_number || r.routeNumber || '',
        driver_name: r.driver_name || '',
        driver_phone: r.driver_phone || '',
        capacity: Number(r.capacity) || 45,
        morning_time: r.morning_time || '07:30 AM',
        evening_time: r.evening_time || '04:30 PM',
        status: r.status || (r.active !== false ? 'on_time' : 'maintenance'),
        stops: (r.stops || []).map(s => ({ name: s.name || '', time: s.time || '' })),
        active: r.active !== false,
      }));
      sendPaginated(res, mapped, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/transport/routes/:id/students', requireRole('college_admin', 'super_admin', 'faculty'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [enrollments, total] = await Promise.all([
        db.collection('transport_enrollments').find({
        routeId: oid(req.params.id),
        status: 'active',
        ...collegeFilter(req),
      }).skip(skip).limit(limit).toArray(),
        db.collection('transport_enrollments').countDocuments({
        routeId: oid(req.params.id),
        status: 'active',
        ...collegeFilter(req),
      }),
      ]);

      const studentIds = enrollments.map(e => e.studentId);
      const students = studentIds.length
        ? await db.collection('users').find({ _id: { $in: studentIds } }).toArray()
        : [];
      const studentMap = new Map(students.map(s => [String(s._id), s]));

      const mapped = enrollments.map(e => {
        const u = studentMap.get(String(e.studentId));
        return {
          id: String(e._id),
          student_id: String(e.studentId),
          name: u?.name || 'Student',
          roll_number: u?.student_id || u?.roll_number || 'N/A',
          department: u?.department || '',
          phone: u?.phone || '',
          pickup_stop: e.pickup_stop || 'Main Gate',
          enrolled_at: e.startDate || '',
        };
      });

      sendPaginated(res, mapped, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/transport/routes', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { route_name, vehicle_number, driver_name, driver_phone, capacity, morning_time, evening_time, stops } = req.body;

      if (!route_name || !route_name.trim()) return sendError(res, 'Route name is required.', 400);
      if (!vehicle_number || !vehicle_number.trim()) return sendError(res, 'Vehicle number is required.', 400);

      const routeDoc = {
        collegeId: oid(req.userCollegeId),
        route_name: route_name.trim(),
        vehicle_number: vehicle_number.trim(),
        driver_name: (driver_name || '').trim(),
        driver_phone: (driver_phone || '').trim(),
        capacity: Number(capacity) || 45,
        morning_time: morning_time || '07:30 AM',
        evening_time: evening_time || '04:30 PM',
        status: 'on_time',
        stops: Array.isArray(stops) ? stops : [],
        active: true,
        createdAt: nowIso(),
      };

      const result = await db.collection('transport_routes').insertOne(routeDoc);
      if (io) emitToCollege(io, req.userCollegeId, 'transport:route_created', { id: String(result.insertedId) });

      res.status(201).json({ id: String(result.insertedId), ...routeDoc });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.put('/transport/routes/:id', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { route_name, vehicle_number, driver_name, driver_phone, capacity, morning_time, evening_time, stops, status, active } = req.body;

      const update = { updatedAt: nowIso() };
      if (route_name !== undefined) update.route_name = route_name.trim();
      if (vehicle_number !== undefined) update.vehicle_number = vehicle_number.trim();
      if (driver_name !== undefined) update.driver_name = driver_name.trim();
      if (driver_phone !== undefined) update.driver_phone = driver_phone.trim();
      if (capacity !== undefined) update.capacity = Number(capacity);
      if (morning_time !== undefined) update.morning_time = morning_time;
      if (evening_time !== undefined) update.evening_time = evening_time;
      if (stops !== undefined) update.stops = Array.isArray(stops) ? stops : [];
      if (status !== undefined) update.status = status;
      if (active !== undefined) update.active = Boolean(active);

      const result = await db.collection('transport_routes').updateOne(
        { _id: oid(req.params.id), ...collegeFilter(req) },
        { $set: update }
      );

      if (result.matchedCount === 0) return sendError(res, 'Route not found.', 404);

      const updated = await db.collection('transport_routes').findOne({ _id: oid(req.params.id) });
      if (io) emitToCollege(io, req.userCollegeId, 'transport:route_updated', { id: req.params.id });

      res.json({ id: String(updated._id), ...updated });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.delete('/transport/routes/:id', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const activeCount = await db.collection('transport_enrollments').countDocuments({
        routeId: oid(req.params.id),
        status: 'active',
        ...collegeFilter(req),
      });

      if (activeCount > 0) {
        return sendError(res, 'Cannot delete route with active student passengers.', 400);
      }

      const result = await db.collection('transport_routes').deleteOne({
        _id: oid(req.params.id),
        ...collegeFilter(req),
      });

      if (result.deletedCount === 0) return sendError(res, 'Route not found.', 404);

      if (io) emitToCollege(io, req.userCollegeId, 'transport:route_deleted', { id: req.params.id });
      res.json({ message: 'Route deleted successfully' });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/transport/routes/:id/broadcast', requireRole('college_admin', 'super_admin', 'faculty'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { message, delayMinutes } = req.body;
      const route = await db.collection('transport_routes').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (!route) return sendError(res, 'Route not found', 404);

      const payload = {
        route_id: req.params.id,
        route_name: route.route_name || '',
        message: message || `Route ${route.route_name} is running ${delayMinutes || 15} minutes behind schedule.`,
        delayMinutes: Number(delayMinutes) || 15,
        sentAt: nowIso(),
      };

      if (io) emitToCollege(io, req.userCollegeId, 'transport:delay_broadcast', payload);
      res.json({ success: true, payload });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/transport/my-route', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      let targetStudentId = req.user._id;

      if (req.user.role === 'parent') {
        const ward = await db.collection('users').findOne({
          $or: [
            { parent_id: oid(req.user._id) },
            { parentId: oid(req.user._id) },
            { parent_email: req.user.email },
            { student_id: req.user.student_id || '' },
          ],
          ...collegeFilter(req),
        });
        if (ward) targetStudentId = ward._id;
      }

      const enrollment = await db.collection('transport_enrollments').findOne({
        studentId: oid(targetStudentId),
        status: 'active',
        ...collegeFilter(req),
      });
      if (!enrollment) return res.json(null);

      const route = await db.collection('transport_routes').findOne({ _id: enrollment.routeId });
      res.json({
        id: String(enrollment._id),
        route_id: String(enrollment.routeId),
        route_name: route ? (route.route_name || route.name || '') : '',
        vehicle_number: route ? (route.vehicle_number || route.routeNumber || '') : '',
        driver_name: route ? (route.driver_name || '') : '',
        driver_phone: route ? (route.driver_phone || '') : '',
        morning_time: route?.morning_time || '07:30 AM',
        evening_time: route?.evening_time || '04:30 PM',
        status: route?.status || 'on_time',
        stops: route ? (route.stops || []).map(s => ({ name: s.name || '', time: s.time || '' })) : [],
        student_id: String(enrollment.studentId),
        student_name: req.user.name || '',
        active: true,
        enrolled_at: enrollment.startDate,
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/transport/enroll', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { routeId, pickup_stop } = req.body;

      const route = await db.collection('transport_routes').findOne({ _id: oid(routeId), ...collegeFilter(req) });
      if (!route) return sendError(res, 'Route not found', 404);

      const existing = await db.collection('transport_enrollments').findOne({
        routeId: oid(routeId),
        studentId: oid(req.user._id),
        status: 'active',
        ...collegeFilter(req),
      });
      if (existing) return sendError(res, 'Already enrolled', 400);

      const enrollment = {
        collegeId: oid(req.userCollegeId),
        routeId: oid(routeId),
        studentId: oid(req.user._id),
        pickup_stop: pickup_stop || (route.stops?.[0]?.name || 'Main Stop'),
        startDate: isoDate(new Date()),
        status: 'active',
      };
      const result = await db.collection('transport_enrollments').insertOne(enrollment);
      enrollment._id = result.insertedId;

      if (io) emitToCollege(io, req.userCollegeId, 'transport:enrolled', { route_id: String(routeId), student_id: String(req.user._id), student_name: req.user.name || '' });

      res.json(enrollment);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/transport/deenroll/:routeId', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const result = await db.collection('transport_enrollments').updateOne(
        {
          routeId: oid(req.params.routeId),
          studentId: oid(req.user._id),
          status: 'active',
          ...collegeFilter(req),
        },
        { $set: { status: 'inactive' } }
      );
      if (result.matchedCount === 0) return sendError(res, 'Enrollment not found', 404);

      if (io) emitToCollege(io, req.userCollegeId, 'transport:deenrolled', { route_id: req.params.routeId, student_id: String(req.user._id) });

      res.json({ success: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/assets', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [assets, total] = await Promise.all([
        db.collection('assets').find({ ...collegeFilter(req) })
        .sort({ name: 1 }).skip(skip).limit(limit).toArray(),
        db.collection('assets').countDocuments({ ...collegeFilter(req) }),
      ]);
      sendPaginated(res, assets.map(serializeAsset), total);
    } catch (e) {
      sendError(res, e.message, 500);
    }
  });

  router.get('/maintenance', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [maintenance, total] = await Promise.all([
        db.collection('asset_maintenance').find({ ...collegeFilter(req) })
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('asset_maintenance').countDocuments({ ...collegeFilter(req) }),
      ]);
      const assetIds = [...new Set(maintenance.map(m => String(m.assetId)).filter(Boolean))];
      const assets = assetIds.length
        ? await db.collection('assets').find({ _id: { $in: assetIds.map(id => oid(id)).filter(Boolean) }, ...collegeFilter(req) }).toArray()
        : [];
      const assetMap = new Map(assets.map(a => [String(a._id), a]));
      sendPaginated(res, maintenance.map(m => serializeMaintenance(m, assetMap)), total);
    } catch (e) {
      sendError(res, e.message, 500);
    }
  });

  router.get('/grievances', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      let filter = { ...collegeFilter(req) };
      if (req.user.role === 'student') {
        filter.userId = oid(req.user._id);
      }
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [grievances, total] = await Promise.all([
        db.collection('grievances').find(filter)
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('grievances').countDocuments(filter),
      ]);
      sendPaginated(res, grievances.map(serializeGrievance), total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/grievances', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { category, subject, title, description, priority, anonymous } = req.body;

      const grievance = {
        collegeId: oid(req.userCollegeId),
        userId: oid(req.user._id),
        category,
        subject: subject || title || '',
        title: title || subject || '',
        description,
        status: 'open',
        priority: priority || 'medium',
        responses: [],
        ticketId: `GR-${makeCode()}`,
        createdAt: nowIso(),
      };

      if (anonymous) {
        delete grievance.userId;
      }

      const result = await db.collection('grievances').insertOne(grievance);
      grievance._id = result.insertedId;

      res.json(serializeGrievance(grievance));
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/grievances/:id/respond', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { text } = req.body;

      const response = {
        userId: oid(req.user._id),
        text,
        createdAt: nowIso(),
      };

      const result = await db.collection('grievances').updateOne(
        { _id: oid(req.params.id), ...collegeFilter(req) },
        {
          $push: { responses: response },
          $set: { status: 'in_progress' },
        }
      );

      if (result.matchedCount === 0) return sendError(res, 'Grievance not found', 404);

      const updated = await db.collection('grievances').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      res.json(serializeGrievance(updated));
    } catch (e) {
      sendError(res, e);
    }
  });

  router.put('/grievances/:id/status', requireRole('college_admin', 'super_admin', 'faculty'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { status, note } = req.body;
      const update = { status: status || 'resolved', updatedAt: nowIso() };
      if (note) update.resolution_note = note;

      const result = await db.collection('grievances').updateOne(
        { _id: oid(req.params.id), ...collegeFilter(req) },
        { $set: update }
      );
      if (result.matchedCount === 0) return sendError(res, 'Grievance not found', 404);

      const updated = await db.collection('grievances').findOne({ _id: oid(req.params.id) });
      res.json(serializeGrievance(updated));
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/visitors', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [visitors, total] = await Promise.all([
        db.collection('visitors').find({ ...collegeFilter(req) })
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('visitors').countDocuments({ ...collegeFilter(req) }),
      ]);
      sendPaginated(res, visitors.map(serializeVisitor), total);
    } catch (e) {
      sendError(res, e.message, 500);
    }
  });

  router.post('/visitors', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { name, purpose, who, phone, type, expectedTime } = req.body || {};
      if (!name || !String(name).trim()) return sendError(res, 'Visitor name is required.');

      const visitor = {
        collegeId: oid(req.userCollegeId),
        name: String(name).trim(),
        purpose: purpose || '',
        who: who || '',
        phone: phone || '',
        type: type || 'guest',
        status: 'pending_approval',
        expectedTime: expectedTime || '',
        createdById: oid(req.user._id),
        createdAt: nowIso(),
      };
      const result = await db.collection('visitors').insertOne(visitor);
      visitor._id = result.insertedId;
      res.json(serializeVisitor(visitor));
    } catch (e) {
      sendError(res, e.message, 500);
    }
  });

  // ── Gate Pass ─────────────────────────────────────────

  router.get('/gate-passes', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      let filter = { ...collegeFilter(req) };
      if (req.user.role === 'student') {
        filter.userId = oid(req.user._id);
      } else if (req.user.role === 'parent') {
        const ward = await db.collection('users').findOne({
          $or: [
            { parent_id: oid(req.user._id) },
            { parentId: oid(req.user._id) },
            { parent_email: req.user.email },
            { student_id: req.user.student_id || '' },
          ],
          ...collegeFilter(req),
        });
        filter.userId = ward ? oid(ward._id) : oid(req.user._id);
      }
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [passes, total] = await Promise.all([
        db.collection('gate_passes').find(filter)
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('gate_passes').countDocuments(filter),
      ]);

      const userIds = [...new Set(passes.map(p => String(p.userId)).filter(Boolean))];
      const hostelIds = [...new Set(passes.map(p => String(p.hostelId)).filter(Boolean))];

      let userMap = {};
      let hostelMap = {};

      if (userIds.length) {
        const users = await db.collection('users').find({ _id: { $in: userIds.map(id => oid(id)) } }).toArray();
        for (const u of users) userMap[String(u._id)] = u;
      }
      if (hostelIds.length) {
        const hostels = await db.collection('hostels').find({ _id: { $in: hostelIds.map(id => oid(id)) } }).toArray();
        for (const h of hostels) hostelMap[String(h._id)] = h;
      }

      const mapped = passes.map(p => ({
        id: String(p._id),
        student_id: String(p.userId),
        student_name: userMap[String(p.userId)]?.name || p.student_name || '',
        hostel_id: String(p.hostelId || ''),
        hostel_name: hostelMap[String(p.hostelId)]?.name || p.hostel_name || '',
        reason: p.reason || '',
        destination: p.destination || '',
        out_time: p.out_time || '',
        expected_return: p.expected_return || '',
        status: p.status || 'pending',
        reviewed_by: p.reviewed_by || null,
        review_note: p.review_note || '',
        created_at: p.createdAt || '',
        reviewed_at: p.reviewed_at || '',
      }));

      sendPaginated(res, mapped, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/gate-passes', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { hostel_id, reason, destination, out_time, expected_return } = req.body;

      if (!reason || !reason.trim()) return sendError(res, 'Reason is required.');
      if (!out_time) return sendError(res, 'Out time is required.');

      let hostel_name = '';
      if (hostel_id) {
        const hostel = await db.collection('hostels').findOne({ _id: oid(hostel_id), ...collegeFilter(req) });
        if (hostel) hostel_name = hostel.name;
      }

      const pass = {
        collegeId: oid(req.userCollegeId),
        userId: oid(req.user._id),
        student_name: req.user.name || '',
        hostelId: hostel_id ? oid(hostel_id) : null,
        hostel_name,
        reason: reason.trim(),
        destination: (destination || '').trim(),
        out_time,
        expected_return: expected_return || '',
        status: 'pending',
        reviewed_by: null,
        review_note: '',
        createdAt: nowIso(),
      };

      const result = await db.collection('gate_passes').insertOne(pass);

      if (io) emitToCollege(io, req.userCollegeId, 'gate_pass:created', { student_id: String(req.user._id), id: String(result.insertedId) });

      res.json({
        id: String(result.insertedId),
        ...pass,
        student_id: String(req.user._id),
        hostel_id: hostel_id || '',
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/gate-passes/:id/approve', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { review_note } = req.body;
      const result = await db.collection('gate_passes').updateOne(
        { _id: oid(req.params.id), ...collegeFilter(req) },
        { $set: { status: 'approved', reviewed_by: oid(req.user._id), review_note: review_note || '', reviewed_at: nowIso() } }
      );
      if (result.matchedCount === 0) return sendError(res, 'Gate pass not found', 404);

      const updated = await db.collection('gate_passes').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (io) emitToCollege(io, req.userCollegeId, 'gate_pass:updated', { id: req.params.id, status: 'approved' });
      res.json({ id: String(updated._id), status: updated.status, reviewed_at: updated.reviewed_at });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/gate-passes/:id/reject', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { review_note } = req.body;
      const result = await db.collection('gate_passes').updateOne(
        { _id: oid(req.params.id), ...collegeFilter(req) },
        { $set: { status: 'rejected', reviewed_by: oid(req.user._id), review_note: review_note || '', reviewed_at: nowIso() } }
      );
      if (result.matchedCount === 0) return sendError(res, 'Gate pass not found', 404);

      const updated = await db.collection('gate_passes').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (io) emitToCollege(io, req.userCollegeId, 'gate_pass:updated', { id: req.params.id, status: 'rejected' });
      res.json({ id: String(updated._id), status: updated.status, reviewed_at: updated.reviewed_at });
    } catch (e) {
      sendError(res, e);
    }
  });

  return router;
}

module.exports = { createCampusRouter };
