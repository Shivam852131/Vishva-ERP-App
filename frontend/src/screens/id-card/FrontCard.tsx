import { themeForRole, displayIdFor, collegeNameFor, detailRowsFor, generateBarcodeLines } from './helpers';
import HolographicOverlay from './HolographicOverlay';
import sharedStyles from './sharedStyles';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { AppImage as Image } from '@/src/components/AppImage';
import { User } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function FrontCard({
  user,
  cardRef,
  hideHolo = false,
}: {
  user: any;
  cardRef?: React.RefObject<View | null>;
  hideHolo?: boolean;
}) {
  const roleTheme = themeForRole(user?.role);
  const RoleIcon = roleTheme.Icon;
  const displayId = displayIdFor(user);
  const rows = detailRowsFor(user);
  const collegeName = collegeNameFor(user);

  return (
    <View ref={cardRef} collapsable={false} style={sharedStyles.card}>
      {/* White header with institute mark */}
      <View style={styles.whiteHeader}>
        <View style={styles.headerLogoRow}>
          <View style={[styles.instituteMark, { backgroundColor: roleTheme.accent }]}>
            <RoleIcon size={16} color={theme.colors.white} />
          </View>
          <Text style={styles.universityHeaderText} numberOfLines={1}>{collegeName.toUpperCase()}</Text>
        </View>
      </View>

      {/* Role-coloured identity section */}
      <LinearGradient
        colors={roleTheme.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.tealSection}
      >
        {!hideHolo && <HolographicOverlay />}
        <View style={styles.geoDecor1} />
        <View style={styles.geoDecor2} />
        <View style={styles.geoDecor3} />

        <View style={styles.roleBadge}>
          <Text style={styles.roleBadgeText} numberOfLines={1}>{roleTheme.label}</Text>
        </View>

        <View style={styles.photoContainer}>
          <View style={styles.photoRing}>
            <View style={styles.photoInner}>
              {user?.avatar ? (
                <Image source={{ uri: user.avatar }} style={styles.photoImage} contentFit="cover" />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <User size={40} color={theme.colors.slate600} />
                </View>
              )}
            </View>
          </View>
        </View>

        <Text style={styles.studentName} numberOfLines={2}>
          {(user?.name || 'Unknown User').toUpperCase()}
        </Text>

        <Text style={styles.studentIdLabel}>{roleTheme.idLabel}</Text>
        <Text style={styles.studentIdNumber} numberOfLines={1}>{displayId}</Text>
      </LinearGradient>

      {/* Role-specific details */}
      <View style={styles.detailsSection}>
        {rows.map((row, idx) => (
          <View
            key={row.label}
            style={[styles.detailRow, idx === rows.length - 1 && { borderBottomWidth: 0 }]}
          >
            <Text style={styles.detailLabel}>{row.label} :</Text>
            <Text style={styles.detailValue} numberOfLines={2}>{row.value}</Text>
          </View>
        ))}
      </View>

      {/* Barcode */}
      <View style={styles.barcodeSection}>
        <View style={styles.barcodeLines}>
          {generateBarcodeLines(displayId).map((line, i) => (
            <View
              key={i}
              style={[styles.barcodeLine, { width: line.width, opacity: line.opacity }]}
            />
          ))}
        </View>
        <Text style={styles.barcodeNumber} numberOfLines={1}>{displayId}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  whiteHeader: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.screen.pad(20),
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  instituteMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  universityHeaderText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.onSurfaceSecondary,
    letterSpacing: 1,
  },
  tealSection: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 24,
    paddingHorizontal: theme.screen.pad(20),
    position: 'relative',
    overflow: 'hidden',
  },
  geoDecor1: {
    position: 'absolute',
    top: -30,
    right: -30,
    width: 120,
    height: 120,
    backgroundColor: 'rgba(255,255,255,0.06)',
    transform: [{ rotate: '45deg' }],
  },
  geoDecor2: {
    position: 'absolute',
    bottom: -20,
    left: -20,
    width: 80,
    height: 80,
    backgroundColor: 'rgba(255,255,255,0.04)',
    transform: [{ rotate: '45deg' }],
  },
  geoDecor3: {
    position: 'absolute',
    top: 20,
    left: 30,
    width: 40,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.03)',
    transform: [{ rotate: '45deg' }],
  },
  roleBadge: {
    alignSelf: 'center',
    maxWidth: '100%',
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    marginBottom: 12,
  },
  roleBadgeText: {
    color: theme.colors.white,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  photoContainer: { alignItems: 'center', marginBottom: 14 },
  photoRing: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.4)',
    padding: theme.screen.pad(3),
  },
  photoInner: {
    flex: 1,
    borderRadius: 42,
    overflow: 'hidden',
    backgroundColor: theme.colors.border,
  },
  photoImage: { width: '100%', height: '100%' },
  photoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.slate300,
  },
  studentName: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.white,
    letterSpacing: 1.5,
    textAlign: 'center',
    marginBottom: 6,
  },
  studentIdLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
  },
  studentIdNumber: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.white,
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 2,
  },
  detailsSection: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: theme.colors.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.screen.pad(14),
  },
  detailRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.slate600,
    width: 90,
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.onSurfaceSecondary,
    flex: 1,
    textTransform: 'uppercase',
  },
  barcodeSection: {
    alignItems: 'center',
    marginTop: 16,
    paddingBottom: 16,
  },
  barcodeLines: {
    flexDirection: 'row',
    gap: 1.2,
    alignItems: 'flex-end',
    height: 36,
  },
  barcodeLine: {
    backgroundColor: theme.colors.slate800,
    height: 36,
    borderRadius: 0.5,
  },
  barcodeNumber: {
    color: theme.colors.onSurfaceSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 3,
    marginTop: 6,
  }
});
