import React from 'react';
import { StyleSheet } from 'react-native';
import { Building2, GraduationCap, BookOpen, Users, Crown } from 'lucide-react-native';
import { theme } from '@/src/theme';

export type RoleTheme = {
  label: string;
  idLabel: string;
  accent: string;
  gradient: [string, string, string];
  Icon: React.ElementType;
};

export const { width: SCREEN_WIDTH } = theme.screen;

export const CARD_WIDTH = SCREEN_WIDTH - 40;

export const CARD_HEIGHT = Math.max(CARD_WIDTH * 1.5, 560);

export const holoStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    overflow: 'hidden',
  },
  shimmer: {
    position: 'absolute',
    top: -100,
    width: 120,
    height: CARD_HEIGHT + 200,
    backgroundColor: 'transparent',
    transform: [{ skewX: '-20deg' }],
    shadowColor: theme.colors.white,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 40,
    elevation: 0,
  },
});

export const ROLE_THEMES: Record<string, RoleTheme> = {
  student: {
    label: 'STUDENT',
    idLabel: 'Student ID',
    accent: theme.colors.idCardTeal,
    gradient: [theme.colors.idCardTeal, theme.colors.idCardTealLight, theme.colors.idCardTeal],
    Icon: GraduationCap,
  },
  faculty: {
    label: 'FACULTY',
    idLabel: 'Faculty ID',
    accent: theme.colors.blue700,
    gradient: [theme.colors.blue900, theme.colors.blue600, theme.colors.blue900],
    Icon: BookOpen,
  },
  parent: {
    label: 'PARENT / GUARDIAN',
    idLabel: 'Guardian ID',
    accent: theme.colors.violet700,
    gradient: [theme.colors.violet800, theme.colors.violet600, theme.colors.violet800],
    Icon: Users,
  },
  college_admin: {
    label: 'COLLEGE ADMIN',
    idLabel: 'Staff ID',
    accent: theme.colors.amber700,
    gradient: [theme.colors.amber800, theme.colors.amber600, theme.colors.amber800],
    Icon: Building2,
  },
  super_admin: {
    label: 'SUPER ADMIN',
    idLabel: 'Admin ID',
    accent: theme.colors.rose700,
    gradient: [theme.colors.rose800, theme.colors.rose600, theme.colors.rose800],
    Icon: Crown,
  },
  accountant: {
    label: 'ACCOUNTANT',
    idLabel: 'Staff ID',
    accent: theme.colors.idCardTeal,
    gradient: [theme.colors.idCardTeal, theme.colors.idCardTealLight, theme.colors.idCardTeal],
    Icon: Building2,
  },
  librarian: {
    label: 'LIBRARIAN',
    idLabel: 'Staff ID',
    accent: theme.colors.blue700,
    gradient: [theme.colors.blue900, theme.colors.blue600, theme.colors.blue900],
    Icon: BookOpen,
  },
  warden: {
    label: 'WARDEN',
    idLabel: 'Staff ID',
    accent: theme.colors.violet700,
    gradient: [theme.colors.violet800, theme.colors.violet600, theme.colors.violet800],
    Icon: Building2,
  },
  transport: {
    label: 'TRANSPORT',
    idLabel: 'Staff ID',
    accent: theme.colors.amber700,
    gradient: [theme.colors.amber800, theme.colors.amber600, theme.colors.amber800],
    Icon: Users,
  },
};
