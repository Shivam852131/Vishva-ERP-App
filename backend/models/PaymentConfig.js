const mongoose = require('mongoose');
const { encrypt, decrypt, isEncrypted } = require('../utils/encryption');

const paymentConfigSchema = new mongoose.Schema({
  collegeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'College',
    required: true,
    unique: true,
    index: true,
  },
  provider: {
    type: String,
    enum: ['razorpay', 'cashfree', 'stripe', 'manual'],
    default: 'razorpay',
  },
  keyId: {
    type: String,
    required: true,
    trim: true,
  },
  keySecret: {
    type: String,
    required: true,
  },
  webhookSecret: {
    type: String,
    default: null,
  },
  mode: {
    type: String,
    enum: ['test', 'live'],
    default: 'test',
  },
  status: {
    type: String,
    enum: ['active', 'inactive'],
    default: 'inactive',
  },
}, { timestamps: true });

// Automatically encrypt secrets before saving
paymentConfigSchema.pre('save', function () {
  if (this.isModified('keySecret') && !isEncrypted(this.keySecret)) {
    this.keySecret = encrypt(this.keySecret);
  }
  if (this.webhookSecret && this.isModified('webhookSecret') && !isEncrypted(this.webhookSecret)) {
    this.webhookSecret = encrypt(this.webhookSecret);
  }
});

// Decryption helper method
paymentConfigSchema.methods.getDecryptedSecrets = function () {
  return {
    provider: this.provider || 'razorpay',
    keyId: this.keyId,
    keySecret: this.keySecret && isEncrypted(this.keySecret) ? decrypt(this.keySecret) : this.keySecret,
    webhookSecret: this.webhookSecret && isEncrypted(this.webhookSecret) ? decrypt(this.webhookSecret) : this.webhookSecret,
  };
};

module.exports = mongoose.model('PaymentConfig', paymentConfigSchema);