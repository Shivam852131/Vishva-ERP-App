import { themeForRole, displayIdFor, collegeNameFor } from './helpers';
import sharedStyles from './sharedStyles';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Lock } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { theme } from '@/src/theme';

export default function BackCard({
  user,
  cardRef,
}: {
  user: any;
  cardRef?: React.RefObject<View | null>;
}) {
  const roleTheme = themeForRole(user?.role);
  const RoleIcon = roleTheme.Icon;
  const displayId = displayIdFor(user);
  const collegeName = collegeNameFor(user);

  return (
    <View ref={cardRef} collapsable={false} style={sharedStyles.card}>
      <View style={styles.backContainer}>
        {/* Header */}
        <View style={styles.backHeader}>
          <View style={styles.backLogoRow}>
            <View style={[styles.instituteMarkSmall, { backgroundColor: roleTheme.accent }]}>
              <RoleIcon size={12} color={theme.colors.white} />
            </View>
            <Text style={styles.backHeaderText} numberOfLines={1}>{collegeName.toUpperCase()}</Text>
          </View>
          <Text style={styles.backSubText}>DIGITAL IDENTITY CARD</Text>
        </View>

        {/* QR Code */}
        <View style={styles.backQrSection}>
          <View style={[styles.backQrBorder, { borderColor: roleTheme.accent }]}>
            <QRCode
              value={JSON.stringify({
                v: user?.collegeCode || user?.collegeId || 'ID',
                id: user?.id,
                n: user?.name,
                styles: displayId,
                e: user?.email,
                r: user?.role,
                c: collegeName,
              })}
              size={120}
              backgroundColor={theme.colors.white}
              color={roleTheme.accent}
            />
          </View>
        </View>

        {/* Info */}
        <View style={styles.backInfo}>
          <View style={styles.backInfoRow}>
            <Text style={styles.backInfoLabel}>NAME</Text>
            <Text style={styles.backInfoValue} numberOfLines={1}>
              {(user?.name || '—').toUpperCase()}
            </Text>
          </View>
          <View style={styles.backInfoRow}>
            <Text style={styles.backInfoLabel}>ID</Text>
            <Text style={styles.backInfoValue} numberOfLines={1}>{displayId}</Text>
          </View>
          <View style={styles.backInfoRow}>
            <Text style={styles.backInfoLabel}>ROLE</Text>
            <Text style={styles.backInfoValue} numberOfLines={1}>{roleTheme.label}</Text>
          </View>
          <View style={styles.backInfoRow}>
            <Text style={styles.backInfoLabel}>EMAIL</Text>
            <Text style={styles.backInfoValue} numberOfLines={1}>{user?.email || '—'}</Text>
          </View>
          <View style={styles.backInfoRow}>
            <Text style={styles.backInfoLabel}>PHONE</Text>
            <Text style={styles.backInfoValue} numberOfLines={1}>{user?.phone || '—'}</Text>
          </View>
        </View>

        {/* Magnetic Stripe */}
        <View style={styles.magneticStripe}>
          <Text style={styles.magneticText} numberOfLines={1}>
            {collegeName.toUpperCase()} • CAMPUS ERP • DIGITAL ID
          </Text>
        </View>

        {/* Terms */}
        <View style={styles.backFooter}>
          <Lock size={8} color={theme.colors.slate400} />
          <Text style={styles.termsText}>
            This card is property of {collegeName}. If found, return to admin office.
            Non-transferable. Must present upon request.
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backContainer: { flex: 1, backgroundColor: theme.colors.bg, padding: theme.screen.pad(16) },
  backHeader: {
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    marginBottom: 12,
  },
  backLogoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  instituteMarkSmall: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backHeaderText: { fontSize: 14, fontWeight: '900', color: theme.colors.onSurfaceSecondary, letterSpacing: 1 },
  backSubText: { fontSize: 9, fontWeight: '700', color: theme.colors.muted, letterSpacing: 2, marginTop: 4 },
  backQrSection: { alignItems: 'center', marginVertical: 12 },
  backQrBorder: {
    padding: theme.screen.pad(12),
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.colors.idCardTeal,
  },
  backInfo: { gap: 6, marginBottom: 12 },
  backInfoRow: { flexDirection: 'row', gap: 8 },
  backInfoLabel: { color: theme.colors.muted, fontSize: 9, fontWeight: '700', width: 50, letterSpacing: 0.5 },
  backInfoValue: { color: theme.colors.onSurfaceSecondary, fontSize: 9, fontWeight: '600', flex: 1 },
  magneticStripe: {
    backgroundColor: theme.colors.slate800,
    height: 32,
    marginHorizontal: -16,
    justifyContent: 'center',
    paddingHorizontal: theme.screen.pad(16),
    marginBottom: 10,
  },
  magneticText: { color: 'rgba(255,255,255,0.15)', fontSize: 7, fontWeight: '600', letterSpacing: 3 },
  backFooter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 8,
  },
  termsText: { color: theme.colors.slate400, fontSize: 7, lineHeight: 11, flex: 1 }
});
