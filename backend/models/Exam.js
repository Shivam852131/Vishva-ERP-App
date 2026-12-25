const mongoose = require('mongoose');

const examSchema = new mongoose.Schema({
  collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College', required: true },
  name: { type: String, trim: true },
  title: { type: String, trim: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  semester: { type: Number },
  examType: { type: String, enum: ['internal', 'midterm', 'final', 'quiz', 'practical', 'practice'], default: 'internal' },
  type: { type: String, trim: true },
  date: { type: Date, required: true },
  startTime: { type: String },
  duration: { type: mongoose.Schema.Types.Mixed }, // minutes or label e.g. '60 minutes'
  totalMarks: { type: Number, required: true, default: 100 },
  passingMarks: { type: Number, default: 40 },
  venue: { type: String },
  instructions: { type: String },
  isPublished: { type: Boolean, default: false },
}, { timestamps: true });

examSchema.pre('validate', function (next) {
  if (!this.name && this.title) this.name = this.title;
  if (!this.title && this.name) this.title = this.name;
  if (!this.type && this.examType) this.type = this.examType;
  if (this.passingMarks === undefined || this.passingMarks === null) {
    this.passingMarks = Math.round((Number(this.totalMarks) || 100) * 0.4);
  }
  next();
});

examSchema.index({ collegeId: 1, courseId: 1, semester: 1 });
examSchema.index({ collegeId: 1, subjectId: 1 });
examSchema.index({ collegeId: 1, date: 1 });

module.exports = mongoose.model('Exam', examSchema);
