import React from 'react';
import { Stethoscope, User, GraduationCap, Heart, Briefcase } from 'lucide-react-native';
import { theme } from '@/src/theme';

export type LeaveType = {
  key: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
  color: string;
  bgColor: string;
};

export const LEAVE_TYPES: LeaveType[] = [
  { key: 'sick', label: 'Sick Leave', shortLabel: 'Sick', icon: <Stethoscope size={16} color={theme.colors.error} />, color: theme.colors.error, bgColor: 'rgba(239,68,68,0.1)' },
  { key: 'personal', label: 'Personal', shortLabel: 'Personal', icon: <User size={16} color={theme.colors.brandPrimary} />, color: theme.colors.brandPrimary, bgColor: 'rgba(99,102,241,0.1)' },
  { key: 'medical', label: 'Medical', shortLabel: 'Medical', icon: <Heart size={16} color={theme.colors.pink500} />, color: theme.colors.pink500, bgColor: 'rgba(236,72,153,0.1)' },
  { key: 'family', label: 'Family Emergency', shortLabel: 'Family', icon: <Heart size={16} color={theme.colors.warning} />, color: theme.colors.warning, bgColor: 'rgba(245,158,11,0.1)' },
  { key: 'academic', label: 'Academic', shortLabel: 'Academic', icon: <GraduationCap size={16} color={theme.colors.success} />, color: theme.colors.success, bgColor: 'rgba(16,185,129,0.1)' },
  { key: 'official', label: 'Official Duty', shortLabel: 'Official', icon: <Briefcase size={16} color={theme.colors.info} />, color: theme.colors.info, bgColor: 'rgba(59,130,246,0.1)' },
];

export const QUICK_REASONS = [
  'Not feeling well, need rest',
  'Family function / wedding',
  'Medical appointment',
  'Personal work',
  'Academic conference',
  'University exam preparation',
];

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
