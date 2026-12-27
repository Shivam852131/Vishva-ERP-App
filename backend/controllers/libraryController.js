const asyncHandler = require('../middleware/asyncHandler');
const { Book, LibraryRecord } = require('../models/Library');
const User = require('../models/User');
const { Notification } = require('../models/Communication');
const { logAudit } = require('../services/auditService');
const { emitDataChange } = require('../utils/realtime');
const { regexFilter } = require('../utils/parseHelpers');
const { buildUpdate } = require('../utils/safeUpdate');
const { getChildStudentIds, NO_MATCH } = require('../utils/accessControl');
const { isAdminUser, canonicalRole } = require('../middleware/rbac');

/**
 * Build the mongo filter for a loan record.
 *
 * Students may only touch their own loans, parents only the loans of their
 * linked children, staff (faculty / collegeAdmin / superadmin) may act on any
 * loan inside the college. Without the parent branch a parent could renew or
 * return *any* student's book.
 */
const buildLoanScope = async (req, recordId) => {
  const query = { _id: recordId, collegeId: req.user.collegeId };

  if (req.user.role === 'student') {
    query.userId = req.user._id;
  } else if (req.user.role === 'parent') {
    const children = await getChildStudentIds(req);
    query.userId = { $in: children.length ? children : [NO_MATCH] };
  }

  return query;
};

// --- BOOK MANAGEMENT ---
const addBook = asyncHandler(async (req, res) => {
  const { title, author, isbn, barcode, publisher, edition, category, subject, totalCopies, location, description } = req.body;
  if (!title || !author) return res.status(400).json({ success: false, message: 'Title and author are required' });

  const book = await Book.create({
    collegeId: req.user.collegeId,
    title: title.trim(),
    author: author.trim(),
    isbn: isbn ? isbn.trim() : undefined,
    barcode: barcode ? barcode.trim() : undefined,
    publisher,
    edition,
    category: category || 'General',
    subject,
    totalCopies: Number(totalCopies) || 1,
    availableCopies: Number(totalCopies) || 1,
    location,
    description,
  });

  logAudit(req, 'create', 'library-book', { resourceId: book._id, description: `Cataloged book: ${book.title}` });
  emitDataChange(req, { collegeId: String(req.user.collegeId), roles: ['student', 'faculty', 'librarian', 'collegeAdmin'], resource: 'library', action: 'created' });
  res.status(201).json({ success: true, book, data: book });
});

const bulkImportBooks = asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body?.books) ? req.body.books : [];
  if (!rows.length) return res.status(400).json({ success: false, message: 'Books array is required' });
  const docs = [];
  for (const row of rows.slice(0, 500)) {
    const title = String(row.title || '').trim();
    const author = String(row.author || '').trim();
    if (!title || !author) continue;
    const copies = Math.max(1, Number(row.totalCopies || row.copies || 1));
    docs.push({
      collegeId: req.user.collegeId,
      title,
      author,
      isbn: row.isbn ? String(row.isbn).trim() : undefined,
      barcode: row.barcode ? String(row.barcode).trim() : undefined,
      publisher: row.publisher || undefined,
      edition: row.edition || undefined,
      category: row.category || 'General',
      subject: row.subject || undefined,
      totalCopies: copies,
      availableCopies: copies,
      location: row.location || undefined,
    });
  }
  if (!docs.length) return res.status(400).json({ success: false, message: 'No valid book rows (title + author) found' });
  const created = await Book.insertMany(docs, { ordered: false }).catch((e) => e.insertedDocs || []);
  logAudit(req, 'bulk_create', 'library-book', { description: `Imported ${created.length} books` });
  emitDataChange(req, { collegeId: String(req.user.collegeId), roles: ['student', 'faculty', 'librarian', 'collegeAdmin'], resource: 'library', action: 'bulk_created' });
  res.status(201).json({ success: true, count: created.length, books: created });
});

const getBooks = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search, category, subject } = req.query;
  const query = { collegeId: req.user.collegeId, isActive: true };
  if (category && category !== 'all') query.category = category;
  if (subject) query.subject = regexFilter(subject);
  if (search) {
    query.$or = [
      { title: regexFilter(search) },
      { author: regexFilter(search) },
      { isbn: regexFilter(search) },
      { barcode: regexFilter(search) },
      { subject: regexFilter(search) },
    ];
  }

  const skip = (Number(page) - 1) * Number(limit);
  const [books, total] = await Promise.all([
    Book.find(query).sort({ title: 1 }).skip(skip).limit(Number(limit)),
    Book.countDocuments(query),
  ]);

  if (req.clientDialect === 'android') {
    res.setHeader('X-Total-Count', String(total));
    return res.json(books.map((b) => ({
      ...b.toObject(),
      id: String(b._id),
      total: b.totalCopies || 1,
      available: b.availableCopies ?? 0,
    })));
  }

  res.json({
    success: true,
    books,
    data: books,
    total,
    page: Number(page),
    pages: Math.ceil(total / Number(limit))
  });
});

const getBookById = asyncHandler(async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, collegeId: req.user.collegeId });
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });
  res.json({ success: true, book, data: book });
});

const getBookByISBN = asyncHandler(async (req, res) => {
  const { isbn } = req.params;
  const book = await Book.findOne({
    collegeId: req.user.collegeId,
    isActive: true,
    $or: [{ isbn: isbn.trim() }, { barcode: isbn.trim() }]
  });
  if (!book) return res.status(404).json({ success: false, message: `Book with identifier ${isbn} not found` });
  res.json({ success: true, book, data: book });
});

const updateBook = asyncHandler(async (req, res) => {
  const book = await Book.findOneAndUpdate(
    { _id: req.params.id, collegeId: req.user.collegeId },
    // `availableCopies` is maintained by the issue/return flow - a client
    // update must not be able to inflate the catalogue inventory.
    buildUpdate(Book, req.body, ['availableCopies']),
    { new: true, runValidators: true }
  );
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });
  logAudit(req, 'update', 'library-book', { resourceId: book._id, description: `Updated book: ${book.title}` });
  res.json({ success: true, book, data: book });
});

const deleteBook = asyncHandler(async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, collegeId: req.user.collegeId });
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });
  const activeIssues = await LibraryRecord.countDocuments({ bookId: book._id, status: { $in: ['issued', 'overdue', 'reserved'] } });
  if (activeIssues > 0) {
    return res.status(400).json({ success: false, message: `Cannot delete: ${activeIssues} active loan/reservation(s) exist` });
  }
  book.isActive = false;
  await book.save();
  logAudit(req, 'delete', 'library-book', { resourceId: book._id, description: `Deactivated book: ${book.title}` });
  res.json({ success: true, message: 'Book deactivated' });
});

// --- ISSUE / RETURN / RENEW / RESERVE ---
const issueBook = asyncHandler(async (req, res) => {
  const bookId = req.params.id || req.body.bookId || req.body.id;
  const { userId, rollNo, dueDays = 14 } = req.body;
  if (!bookId) return res.status(400).json({ success: false, message: 'bookId is required' });

  let targetUserId = userId;
  if (req.user.role === 'student') {
    targetUserId = req.user._id;
  } else if (rollNo) {
    const student = await User.findOne({ rollNo: rollNo.trim(), collegeId: req.user.collegeId });
    if (!student) return res.status(404).json({ success: false, message: `Student with roll number "${rollNo}" not found` });
    targetUserId = student._id;
  }

  if (!targetUserId) return res.status(400).json({ success: false, message: 'Student / User is required' });

  const book = await Book.findOne({ _id: bookId, collegeId: req.user.collegeId, isActive: true });
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });

  const student = await User.findOne({ _id: targetUserId, collegeId: req.user.collegeId }).select('name rollNo email department');
  if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

  const activeIssue = await LibraryRecord.findOne({ bookId: book._id, userId: targetUserId, status: { $in: ['issued', 'overdue'] } });
  if (activeIssue) return res.status(400).json({ success: false, message: 'Student already has this book issued' });

  const activeTotal = await LibraryRecord.countDocuments({ userId: targetUserId, collegeId: req.user.collegeId, status: { $in: ['issued', 'overdue'] } });
  if (activeTotal >= 5 && !req.body?.overrideLimit) {
    return res.status(400).json({ success: false, message: 'Maximum active borrowing limit (5 books) reached' });
  }

  const existingHold = await LibraryRecord.findOne({ bookId: book._id, userId: targetUserId, status: 'reserved' });
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + (parseInt(dueDays, 10) || 14));

  let record;
  if (existingHold) {
    existingHold.status = 'issued';
    existingHold.issuedDate = new Date();
    existingHold.dueDate = dueDate;
    existingHold.remarks = 'Issued from reservation hold';
    record = await existingHold.save();
  } else {
    if (book.availableCopies <= 0) return res.status(400).json({ success: false, message: 'No copies available for issue' });
    record = await LibraryRecord.create({
      collegeId: req.user.collegeId,
      bookId: book._id,
      userId: targetUserId,
      issuedDate: new Date(),
      dueDate,
      status: 'issued',
    });
    book.availableCopies = Math.max(0, book.availableCopies - 1);
    await book.save();
  }

  const populated = await LibraryRecord.findById(record._id)
    .populate('bookId', 'title author isbn category location')
    .populate('userId', 'name rollNo email department');

  logAudit(req, 'create', 'library-issue', { resourceId: record._id, description: `Issued "${book.title}" to ${student.name}` });
  res.status(201).json({
    success: true,
    message: `"${book.title}" successfully issued to ${student.name}`,
    record: populated,
    data: populated
  });
});

const reserveBook = asyncHandler(async (req, res) => {
  const bookId = req.params.id || req.body.bookId || req.body.id;
  if (!bookId) return res.status(400).json({ success: false, message: 'bookId is required' });

  const book = await Book.findOne({ _id: bookId, collegeId: req.user.collegeId, isActive: true });
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });

  const active = await LibraryRecord.findOne({ bookId: book._id, userId: req.user._id, status: { $in: ['issued', 'reserved', 'overdue'] } });
  if (active) return res.status(400).json({ success: false, message: 'You already have an active loan or reservation for this book' });

  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 7); // 7 days hold

  const record = await LibraryRecord.create({
    collegeId: req.user.collegeId,
    bookId: book._id,
    userId: req.user._id,
    issuedDate: new Date(),
    dueDate,
    status: 'reserved',
    remarks: 'Student self-reservation hold',
  });

  if (book.availableCopies > 0) {
    book.availableCopies -= 1;
    await book.save();
  }

  const populated = await LibraryRecord.findById(record._id)
    .populate('bookId', 'title author isbn category location')
    .populate('userId', 'name rollNo email department');

  logAudit(req, 'create', 'library-reservation', { resourceId: record._id, description: `Reserved book: ${book.title}` });
  res.status(201).json({
    success: true,
    message: `"${book.title}" successfully reserved`,
    record: populated,
    data: populated
  });
});

const renewBook = asyncHandler(async (req, res) => {
  const recordId = req.params.id || req.body.recordId || req.body.id;
  if (!recordId) return res.status(400).json({ success: false, message: 'Loan record ID is required' });

  const query = await buildLoanScope(req, recordId);

  const record = await LibraryRecord.findOne(query).populate('bookId', 'title');
  if (!record) return res.status(404).json({ success: false, message: 'Issue record not found' });
  if (record.status === 'returned') return res.status(400).json({ success: false, message: 'Book is already returned' });

  // Cap the number of renewals so a loan cannot be extended forever.
  const MAX_RENEWALS = 3;
  if ((record.renewalCount || 0) >= MAX_RENEWALS) {
    return res.status(400).json({ success: false, message: `Maximum of ${MAX_RENEWALS} renewals reached for this loan` });
  }

  // Extend due date by 14 days
  const baseDate = new Date() > record.dueDate ? new Date() : record.dueDate;
  const newDueDate = new Date(baseDate);
  newDueDate.setDate(newDueDate.getDate() + 14);

  record.dueDate = newDueDate;
  record.renewalCount = (record.renewalCount || 0) + 1;
  if (record.status === 'overdue') record.status = 'issued';
  await record.save();

  logAudit(req, 'update', 'library-renew', { resourceId: record._id, description: `Renewed loan for: ${record.bookId?.title || 'Book'}` });
  res.json({ success: true, message: 'Book loan renewed for 14 days', record, data: record });
});

const returnBook = asyncHandler(async (req, res) => {
  const recordId = req.params.id || req.body.recordId || req.body.id;
  if (!recordId) return res.status(400).json({ success: false, message: 'Loan record ID is required' });

  // Ownership scoped: only the borrower (or their parent / library staff)
  // can mark a loan as returned.
  const query = await buildLoanScope(req, recordId);

  const record = await LibraryRecord.findOne(query).populate('bookId', 'title');
  if (!record) return res.status(404).json({ success: false, message: 'Issue record not found' });
  if (record.status === 'returned') return res.status(400).json({ success: false, message: 'Book already returned' });

  record.returnDate = new Date();
  record.status = 'returned';
  if (record.returnDate > record.dueDate) {
    const daysLate = Math.ceil((record.returnDate - record.dueDate) / (1000 * 60 * 60 * 24));
    record.fine = daysLate * 10;
  }
  if (req.body?.waiveFine && isAdminOrStaff(req.user)) {
    record.fine = 0;
  }
  await record.save();

  await Book.findByIdAndUpdate(record.bookId, { $inc: { availableCopies: 1 } });
  logAudit(req, 'update', 'library-return', { resourceId: record._id, description: `Returned book: ${record.bookId?.title || 'Book'}. Fine: ₹${record.fine || 0}` });
  if (req.clientDialect === 'android') {
    return res.json({
      message: 'Book returned successfully',
      fine: record.fine || 0,
      returnDate: record.returnDate,
    });
  }
  res.json({
    success: true,
    message: record.fine > 0 ? `Returned. Overdue Fine: ₹${record.fine}` : 'Returned successfully',
    record,
    data: record
  });
});

const fulfillReservation = asyncHandler(async (req, res) => {
  const record = await LibraryRecord.findOne({
    _id: req.params.id,
    collegeId: req.user.collegeId,
    status: 'reserved',
  }).populate('bookId', 'title').populate('userId', 'name rollNo');
  if (!record) return res.status(404).json({ success: false, message: 'Active reservation not found' });
  const dueDays = parseInt(req.body?.dueDays, 10) || 14;
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + dueDays);
  record.status = 'issued';
  record.issuedDate = new Date();
  record.dueDate = dueDate;
  record.remarks = 'Reservation fulfilled';
  await record.save();
  logAudit(req, 'update', 'library-reservation-fulfilled', { resourceId: record._id, description: `Fulfilled reservation for "${record.bookId?.title}"` });
  emitDataChange(req, { collegeId: String(req.user.collegeId), roles: ['student', 'faculty', 'librarian', 'collegeAdmin'], resource: 'library', action: 'updated' });
  res.json({ success: true, message: 'Reservation issued as active loan', record });
});

const cancelReservation = asyncHandler(async (req, res) => {
  const query = { _id: req.params.id, collegeId: req.user.collegeId, status: 'reserved' };
  if (!isAdminOrStaff(req.user)) query.userId = req.user._id;
  const record = await LibraryRecord.findOne(query);
  if (!record) return res.status(404).json({ success: false, message: 'Reservation not found' });
  record.status = 'returned';
  record.returnDate = new Date();
  record.remarks = req.body?.reason || 'Reservation cancelled';
  await record.save();
  await Book.findByIdAndUpdate(record.bookId, { $inc: { availableCopies: 1 } });
  logAudit(req, 'update', 'library-reservation-cancelled', { resourceId: record._id, description: 'Cancelled book reservation' });
  res.json({ success: true, message: 'Reservation cancelled', record });
});

const payFine = asyncHandler(async (req, res) => {
  const recordId = req.params.id || req.body.recordId || req.body.id;
  const query = await buildLoanScope(req, recordId);

  const record = await LibraryRecord.findOne(query);
  if (!record) return res.status(404).json({ success: false, message: 'Record not found' });
  if (!record.fine || record.fine <= 0) return res.status(400).json({ success: false, message: 'No fine pending on this loan' });

  const waive = Boolean(req.body?.waive) && isAdminOrStaff(req.user);
  if (waive) {
    record.fine = 0;
    record.finePaid = true;
    record.remarks = `${record.remarks || ''} [Fine waived]`.trim();
  } else {
    record.finePaid = true;
  }
  await record.save();
  logAudit(req, 'update', 'library-fine-paid', { resourceId: record._id, description: waive ? 'Overdue fine waived' : `Fine of ₹${record.fine} paid` });
  res.json({ success: true, message: waive ? 'Fine waived' : `Fine of ₹${record.fine} marked as paid`, record, data: record });
});

const markBookLost = asyncHandler(async (req, res) => {
  const record = await LibraryRecord.findOne({ _id: req.params.id, collegeId: req.user.collegeId }).populate('bookId', 'title totalCopies availableCopies');
  if (!record) return res.status(404).json({ success: false, message: 'Loan record not found' });
  if (record.status === 'returned' || record.status === 'lost') {
    return res.status(400).json({ success: false, message: `Loan is already marked as ${record.status}` });
  }
  const replacementCost = Math.max(0, Number(req.body?.replacementCost || 500));
  record.status = 'lost';
  record.fine = replacementCost;
  record.finePaid = Boolean(req.body?.finePaid);
  record.remarks = req.body?.remarks || 'Book marked lost/damaged';
  await record.save();
  if (record.bookId) {
    const newTotal = Math.max(0, Number(record.bookId.totalCopies || 1) - 1);
    const newAvail = Math.min(newTotal, Number(record.bookId.availableCopies || 0));
    await Book.findByIdAndUpdate(record.bookId._id, { totalCopies: newTotal, availableCopies: newAvail });
  }
  logAudit(req, 'update', 'library-lost', { resourceId: record._id, description: `Marked "${record.bookId?.title}" as lost (Fine: ₹${replacementCost})` });
  emitDataChange(req, { collegeId: String(req.user.collegeId), roles: ['librarian', 'collegeAdmin', 'student'], resource: 'library', action: 'updated' });
  res.json({ success: true, message: `Marked lost. Replacement charge: ₹${replacementCost}`, record });
});

const scanOverdue = asyncHandler(async (req, res) => {
  const now = new Date();
  const finePerDay = Math.max(1, Number(req.body?.finePerDay) || 10);
  const overdueRecords = await LibraryRecord.find({
    collegeId: req.user.collegeId,
    status: { $in: ['issued', 'overdue'] },
    dueDate: { $lt: now },
  });

  let updatedCount = 0;
  for (const record of overdueRecords) {
    const daysLate = Math.max(1, Math.ceil((now - record.dueDate) / (1000 * 60 * 60 * 24)));
    record.status = 'overdue';
    record.fine = daysLate * finePerDay;
    await record.save();
    updatedCount++;
  }

  emitDataChange(req, { collegeId: String(req.user.collegeId), roles: ['librarian', 'collegeAdmin'], resource: 'library', action: 'updated' });
  res.json({ success: true, message: `Overdue scan complete. Updated ${updatedCount} records`, updatedCount });
});

const sendOverdueReminders = asyncHandler(async (req, res) => {
  const now = new Date();
  const filter = {
    collegeId: req.user.collegeId,
    $or: [{ status: 'overdue' }, { status: 'issued', dueDate: { $lt: now } }],
  };
  if (Array.isArray(req.body?.recordIds) && req.body.recordIds.length) {
    filter._id = { $in: req.body.recordIds };
  }
  const overdue = await LibraryRecord.find(filter).populate('bookId', 'title').lean();
  const notifications = overdue.map((r) => {
    const daysLate = Math.max(1, Math.ceil((now - new Date(r.dueDate)) / (1000 * 60 * 60 * 24)));
    const fine = r.fine || daysLate * 10;
    return {
      userId: r.userId,
      collegeId: req.user.collegeId,
      title: 'Overdue Library Book Reminder',
      body: `"${r.bookId?.title || 'Library Book'}" is overdue by ${daysLate} day(s). Accrued fine: ₹${fine}. Please return or renew promptly.`,
      type: 'library',
      metadata: { recordId: String(r._id), fine },
    };
  });
  if (notifications.length) {
    await Notification.insertMany(notifications, { ordered: false }).catch(() => {});
  }
  logAudit(req, 'bulk_notify', 'library', { description: `Dispatched ${notifications.length} overdue reminders` });
  res.json({ success: true, sent: notifications.length, message: `Sent ${notifications.length} overdue reminders` });
});

const getIssueRecords = asyncHandler(async (req, res) => {
  const { page = 1, limit = 50, status, userId, bookId } = req.query;
  const query = { collegeId: req.user.collegeId };
  if (status) query.status = status;
  if (userId) query.userId = userId;
  if (bookId) query.bookId = bookId;

  const skip = (Number(page) - 1) * Number(limit);
  const [records, total] = await Promise.all([
    LibraryRecord.find(query)
      .populate('bookId', 'title author isbn category location barcode')
      .populate('userId', 'name rollNo email department')
      .sort({ issuedDate: -1 })
      .skip(skip)
      .limit(Number(limit)),
    LibraryRecord.countDocuments(query),
  ]);

  if (req.clientDialect === 'android') {
    res.setHeader('X-Total-Count', String(total));
    return res.json(records.map((r) => ({ ...r.toObject(), id: String(r._id) })));
  }

  res.json({
    success: true,
    records,
    data: records,
    total,
    page: Number(page),
    pages: Math.ceil(total / Number(limit))
  });
});

const getMyIssues = asyncHandler(async (req, res) => {
  const records = await LibraryRecord.find({ userId: req.user._id, collegeId: req.user.collegeId })
    .populate('bookId', 'title author isbn category location barcode')
    .sort({ issuedDate: -1 });

  // Auto calculate fine for overdue items if still issued
  const now = new Date();
  const enriched = records.map(r => {
    const obj = r.toObject();
    if ((obj.status === 'issued' || obj.status === 'overdue') && new Date(obj.dueDate) < now) {
      const daysLate = Math.ceil((now - new Date(obj.dueDate)) / (1000 * 60 * 60 * 24));
      obj.fine = daysLate * 10;
      obj.isOverdue = true;
    }
    return obj;
  });

  if (req.clientDialect === 'android') {
    res.setHeader('X-Total-Count', String(enriched.length));
    return res.json(enriched.map((r) => ({ ...r, id: String(r._id) })));
  }

  res.json({ success: true, records: enriched, data: enriched });
});

const getLibraryStats = asyncHandler(async (req, res) => {
  const collegeId = req.user.collegeId;
  const [totalBooks, copiesAgg, issuedCount, overdueCount, lostCount, fineSum, pendingFineSum, reservedCount, categoryAgg, topAgg] = await Promise.all([
    Book.countDocuments({ collegeId, isActive: true }),
    Book.aggregate([
      { $match: { collegeId, isActive: true } },
      { $group: { _id: null, available: { $sum: '$availableCopies' }, total: { $sum: '$totalCopies' } } },
    ]),
    LibraryRecord.countDocuments({ collegeId, status: 'issued' }),
    LibraryRecord.countDocuments({ collegeId, status: 'overdue' }),
    LibraryRecord.countDocuments({ collegeId, status: 'lost' }),
    LibraryRecord.aggregate([
      { $match: { collegeId, fine: { $gt: 0 }, finePaid: true } },
      { $group: { _id: null, total: { $sum: '$fine' } } },
    ]),
    LibraryRecord.aggregate([
      { $match: { collegeId, fine: { $gt: 0 }, finePaid: { $ne: true } } },
      { $group: { _id: null, total: { $sum: '$fine' } } },
    ]),
    LibraryRecord.countDocuments({ collegeId, status: 'reserved' }),
    Book.aggregate([
      { $match: { collegeId, isActive: true } },
      { $group: { _id: '$category', count: { $sum: 1 }, copies: { $sum: '$totalCopies' } } },
    ]),
    LibraryRecord.aggregate([
      { $match: { collegeId } },
      { $group: { _id: '$bookId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'books', localField: '_id', foreignField: '_id', as: 'book' } },
      { $project: { count: 1, title: { $arrayElemAt: ['$book.title', 0] }, author: { $arrayElemAt: ['$book.author', 0] } } },
    ]),
  ]);

  const stats = {
    totalBooks,
    totalCopies: copiesAgg[0]?.total || 0,
    availableCopies: copiesAgg[0]?.available || 0,
    currentlyIssued: issuedCount,
    overdue: overdueCount,
    lostCount,
    reserved: reservedCount,
    categoryBreakdown: Object.fromEntries(categoryAgg.map((c) => [c._id || 'General', c.count])),
    topBorrowed: topAgg.filter((t) => t.title),
  };

  // Institution-wide fine revenue is a financial metric - exposed to college
  // administrators, super admins, and librarians (stripped for students/parents/faculty).
  if (isAdminUser(req.user) || canonicalRole(req.user?.role) === 'librarian') {
    stats.totalFineCollected = fineSum[0]?.total || 0;
    stats.pendingFines = pendingFineSum[0]?.total || 0;
  }

  // If student requests, enrich with personal loan statistics
  if (req.user.role === 'student') {
    const studentIssues = await LibraryRecord.find({ collegeId, userId: req.user._id });
    const now = new Date();
    stats.myIssued = studentIssues.filter(r => r.status === 'issued' || r.status === 'overdue').length;
    stats.myOverdue = studentIssues.filter(r => (r.status === 'overdue') || (r.status === 'issued' && new Date(r.dueDate) < now)).length;
    stats.myReserved = studentIssues.filter(r => r.status === 'reserved').length;
    stats.myFines = studentIssues.reduce((acc, r) => acc + (r.fine || 0), 0);
  }

  res.json({
    success: true,
    stats,
    data: stats,
    ...(req.clientDialect === 'android' ? {
      total_titles: stats.totalBooks,
      total_copies: stats.availableCopies + stats.currentlyIssued,
      available_copies: stats.availableCopies,
      issued_count: stats.currentlyIssued,
      overdue_count: stats.overdue,
      total_fines: stats.totalFineCollected || 0,
    } : {}),
  });
});

const getLibraryBorrowers = asyncHandler(async (req, res) => {
  const { search = '', role } = req.query;
  const query = {
    collegeId: req.user.collegeId,
    role: role ? String(role) : { $in: ['student', 'faculty'] },
    isActive: true,
  };
  if (String(search).trim()) {
    const rx = regexFilter(String(search).trim());
    query.$or = [{ name: rx }, { email: rx }, { rollNo: rx }];
  }
  const users = await User.find(query).select('name email role rollNo department semester').sort({ name: 1 }).limit(150).lean();
  res.json({ success: true, borrowers: users, students: users });
});

const exportLibraryReport = asyncHandler(async (req, res) => {
  const { safeCsvCell } = require('../utils/csvSafe');
  const collegeId = req.user.collegeId;
  const clean = safeCsvCell;

  if (req.query.type === 'circulation') {
    const issues = await LibraryRecord.find({ collegeId })
      .populate('bookId', 'title author isbn barcode')
      .populate('userId', 'name rollNo email department')
      .sort({ issuedDate: -1 })
      .lean();
    let csv = 'Record ID,Book Title,ISBN,Borrower,Roll No,Department,Issued Date,Due Date,Return Date,Status,Fine,Fine Paid\n';
    issues.forEach((r) => {
      csv += [
        clean(r._id),
        clean(r.bookId?.title || ''),
        clean(r.bookId?.isbn || ''),
        clean(r.userId?.name || ''),
        clean(r.userId?.rollNo || ''),
        clean(r.userId?.department || ''),
        r.issuedDate ? new Date(r.issuedDate).toISOString().slice(0, 10) : '',
        r.dueDate ? new Date(r.dueDate).toISOString().slice(0, 10) : '',
        r.returnDate ? new Date(r.returnDate).toISOString().slice(0, 10) : '',
        clean(r.status),
        r.fine || 0,
        r.finePaid ? 'Yes' : 'No',
      ].join(',') + '\n';
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=library-circulation-${new Date().toISOString().slice(0, 10)}.csv`);
    return res.status(200).send(csv);
  }

  const books = await Book.find({ collegeId, isActive: true }).sort({ title: 1 });
  let csv = 'Book ID,Title,Author,ISBN,Barcode,Category,Subject,Location / Shelf,Total Copies,Available Copies,Currently Issued\n';
  books.forEach(b => {
    const issued = (b.totalCopies || 1) - (b.availableCopies !== undefined ? b.availableCopies : 1);
    csv += [
      clean(b._id),
      clean(b.title),
      clean(b.author),
      clean(b.isbn || 'N/A'),
      clean(b.barcode || 'N/A'),
      clean(b.category || 'General'),
      clean(b.subject || 'N/A'),
      clean(b.location || 'Main Stack'),
      b.totalCopies || 1,
      b.availableCopies !== undefined ? b.availableCopies : 1,
      Math.max(0, issued)
    ].join(',') + '\n';
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=library-catalog-${new Date().toISOString().slice(0, 10)}.csv`);
  res.status(200).send(csv);
});

const isAdminOrStaff = (user) => isAdminUser(user) || ['faculty', 'librarian'].includes(canonicalRole(user?.role));

const adminIssueBook = asyncHandler(async (req, res) => {
  const { bookId, student_id, studentId, userId, dueDate } = req.body || {};
  const identifier = student_id || studentId || userId;
  if (!bookId || !identifier) {
    return res.status(400).json({ success: false, message: 'Book ID and Student identifier are required' });
  }
  const mongoose = require('mongoose');
  const orQuery = [{ studentCode: identifier }, { rollNo: identifier }, { email: String(identifier).toLowerCase() }];
  if (mongoose.Types.ObjectId.isValid(String(identifier))) orQuery.unshift({ _id: identifier });
  const targetUser = await User.findOne({ collegeId: req.user.collegeId, $or: orQuery });
  if (!targetUser) return res.status(404).json({ success: false, message: 'Student not found' });

  const book = await Book.findOne({ _id: bookId, collegeId: req.user.collegeId, isActive: true });
  if (!book) return res.status(404).json({ success: false, message: 'Book not found' });
  if (book.availableCopies <= 0) return res.status(400).json({ success: false, message: 'No copies currently available' });

  const existing = await LibraryRecord.findOne({
    collegeId: req.user.collegeId,
    bookId: book._id,
    userId: targetUser._id,
    status: { $in: ['issued', 'overdue', 'reserved'] },
  });
  if (existing) return res.status(409).json({ success: false, message: 'Student already has this book issued' });

  const resolvedDue = dueDate ? new Date(dueDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const record = await LibraryRecord.create({
    collegeId: req.user.collegeId,
    bookId: book._id,
    userId: targetUser._id,
    issuedDate: new Date(),
    dueDate: resolvedDue,
    status: 'issued',
  });
  await Book.findByIdAndUpdate(book._id, { $inc: { availableCopies: -1 } });

  const payload = { ...record.toObject(), student_name: targetUser.name };
  if (req.clientDialect === 'android') return res.status(201).json(payload);
  res.status(201).json({ success: true, record: payload, data: payload });
});

module.exports = {
  addBook,
  bulkImportBooks,
  getBooks,
  getBookById,
  getBookByISBN,
  updateBook,
  deleteBook,
  issueBook,
  adminIssueBook,
  reserveBook,
  fulfillReservation,
  cancelReservation,
  renewBook,
  returnBook,
  markBookLost,
  payFine,
  scanOverdue,
  sendOverdueReminders,
  getIssueRecords,
  getMyIssues,
  getLibraryBorrowers,
  getLibraryStats,
  exportLibraryReport,
};
