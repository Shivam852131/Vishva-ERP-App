import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, Pressable, Animated,
  ScrollView, RefreshControl, StatusBar,
  Alert, Platform, Linking, ActivityIndicator,
} from 'react-native';
import RNFS from 'react-native-fs';
import { LinearGradient } from '@/src/components/LinearGradient';
import { AppImage as Image } from '@/src/components/AppImage';
import {
  Download, Share2, QrCode, Shield,
  Building2, GraduationCap, User, Check, Fingerprint, Wifi,
  Lock, Star, CreditCard, BadgeCheck, BookOpen, Users, Crown,
  FileText, X,
} from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from '@/src/native/sharing';
import { useAuth } from '@/src/providers/AuthContext';
import { theme } from '@/src/theme';
import { Card, SectionTitle, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { SCREEN_WIDTH, CARD_WIDTH, CARD_HEIGHT, holoStyles, ROLE_THEMES } from '@/src/screens/id-card/constants';
import { themeForRole, displayIdFor, collegeNameFor } from '@/src/screens/id-card/helpers';
import sharedStyles from '@/src/screens/id-card/sharedStyles';
import FrontCard from '@/src/screens/id-card/FrontCard';
import BackCard from '@/src/screens/id-card/BackCard';
import HolographicOverlay from '@/src/screens/id-card/HolographicOverlay';
import FlipCard from '@/src/screens/id-card/FlipCard';
import ActionButtons from '@/src/screens/id-card/ActionButtons';
import CardDetails from '@/src/screens/id-card/CardDetails';
import SecurityFeatures from '@/src/screens/id-card/SecurityFeatures';
import DownloadModal from '@/src/screens/id-card/DownloadModal';
import VerifyModal from '@/src/screens/id-card/VerifyModal';

export default function IdCardScreen() {
  const { user } = useAuth();
  const [flipped, setFlipped] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showVerify, setShowVerify] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgressText, setDownloadProgressText] = useState('');
  const flipAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  // Refs for interactive cards and clean offscreen capture cards
  const cardFrontRef = useRef<View>(null);
  const cardBackRef = useRef<View>(null);
  const staticFrontRef = useRef<View>(null);
  const staticBackRef = useRef<View>(null);

  const frontInterpolate = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['0deg', '180deg'],
  });
  const backInterpolate = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['180deg', '360deg'],
  });
  const frontOpacity = flipAnim.interpolate({
    inputRange: [0, 90, 91, 180],
    outputRange: [1, 1, 0, 0],
  });
  const backOpacity = flipAnim.interpolate({
    inputRange: [0, 90, 91, 180],
    outputRange: [0, 0, 1, 1],
  });
  const glowScale = glowAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.02, 1],
  });

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0, duration: 2000, useNativeDriver: true }),
      ]),
    ).start();
  }, []);

  const flipCard = () => {
    Animated.parallel([
      Animated.spring(flipAnim, {
        toValue: flipped ? 0 : 180,
        friction: 8,
        tension: 10,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.spring(glowAnim, { toValue: 1, friction: 3, tension: 50, useNativeDriver: true }),
        Animated.spring(glowAnim, { toValue: 0, friction: 8, tension: 10, useNativeDriver: true }),
      ]),
    ]).start();
    setFlipped(!flipped);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await new Promise(r => setTimeout(r, 800));
    setRefreshing(false);
  };

  const roleTheme = themeForRole(user?.role);
  const accent = roleTheme.accent;
  const displayId = displayIdFor(user);
  const collegeName = collegeNameFor(user);

  const getDownloadDir = () => {
    if (Platform.OS === 'android') {
      return RNFS.DownloadDirectoryPath || RNFS.ExternalDirectoryPath || RNFS.DocumentDirectoryPath;
    }
    return RNFS.DocumentDirectoryPath;
  };

  // Share visible card side cleanly
  const shareCard = async () => {
    try {
      setSharing(true);
      const targetRef = flipped
        ? (staticBackRef.current ? staticBackRef : cardBackRef)
        : (staticFrontRef.current ? staticFrontRef : cardFrontRef);

      if (!targetRef.current) {
        throw new Error('Card is not ready yet. Please wait a moment and try again.');
      }

      const side = flipped ? 'Back' : 'Front';
      const uri = await captureRef(targetRef, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `Share Digital ID Card (${side})`,
        });
      }
    } catch (err: any) {
      console.warn('Share failed:', err);
      Alert.alert('Share Error', err?.message || 'Could not share digital ID card.');
    } finally {
      setSharing(false);
    }
  };

  // Download high-resolution PNG of front or back
  const downloadCardImage = async (side: 'front' | 'back') => {
    try {
      setDownloading(true);
      setDownloadProgressText(`Exporting ${side === 'front' ? 'Front' : 'Back'} Card...`);

      const targetRef = side === 'front'
        ? (staticFrontRef.current ? staticFrontRef : cardFrontRef)
        : (staticBackRef.current ? staticBackRef : cardBackRef);

      if (!targetRef.current) {
        throw new Error('Card view is not ready yet. Please try again.');
      }

      const base64 = await captureRef(targetRef, {
        format: 'png',
        quality: 1,
        result: 'base64',
      });

      const dir = getDownloadDir();
      const safeId = displayId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `ID_Card_${safeId}_${side.toUpperCase()}_${Date.now()}.png`;
      const filePath = `${dir}/${fileName}`;

      await RNFS.writeFile(filePath, base64, 'base64');
      if (Platform.OS === 'android' && RNFS.scanFile) {
        await RNFS.scanFile(filePath);
      }

      setShowDownloadModal(false);
      Alert.alert(
        'Card Downloaded Successfully',
        `Saved ${side.toUpperCase()} card to Downloads folder:\n\n${fileName}`,
        [
          { text: 'OK' },
          {
            text: 'Open File',
            onPress: () => {
              const fileUrl = Platform.OS === 'android' ? `file://${filePath}` : filePath;
              Linking.openURL(fileUrl).catch(() => {
                Alert.alert('Notice', `File is saved at:\n${filePath}`);
              });
            },
          },
        ],
      );
    } catch (err: any) {
      console.error('ID Card download image failed:', err);
      Alert.alert(
        'Download Failed',
        err?.message || 'Could not save ID Card image. Please check storage permissions.',
      );
    } finally {
      setDownloading(false);
      setDownloadProgressText('');
    }
  };

  // Download combined Printable document (HTML / PDF)
  const downloadPrintablePDF = async () => {
    try {
      setDownloading(true);
      setDownloadProgressText('Generating Printable ID Document...');

      const frontRef = staticFrontRef.current ? staticFrontRef : cardFrontRef;
      const backRef = staticBackRef.current ? staticBackRef : cardBackRef;

      if (!frontRef.current || !backRef.current) {
        throw new Error('Card views are not ready yet. Please try again.');
      }

      const [frontBase64, backBase64] = await Promise.all([
        captureRef(frontRef, { format: 'png', quality: 1, result: 'base64' }),
        captureRef(backRef, { format: 'png', quality: 1, result: 'base64' }),
      ]);

      const dateStr = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Digital ID Card - ${user?.name || displayId}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #f8fafc; color: #0f172a; padding: 24px;
      display: flex; flex-direction: column; align-items: center; min-height: 100vh;
    }
    .page-container {
      max-width: 780px; width: 100%; background: #ffffff;
      border-radius: 20px; padding: 32px; box-shadow: 0 8px 30px rgba(0,0,0,0.08);
    }
    .header-banner {
      text-align: center; padding-bottom: 16px; border-bottom: 2px solid #e2e8f0; margin-bottom: 24px;
    }
    .inst-name {
      font-size: 20px; font-weight: 900; color: ${accent}; letter-spacing: 1px; text-transform: uppercase;
    }
    .doc-title {
      font-size: 11px; color: #64748b; margin-top: 4px; letter-spacing: 2px; font-weight: 700;
    }
    .cards-wrapper {
      display: flex; flex-direction: row; justify-content: center; align-items: flex-start;
      gap: 28px; flex-wrap: wrap; margin: 20px 0;
    }
    .card-box { text-align: center; }
    .card-side-label {
      font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;
    }
    .card-image {
      width: 300px; height: auto; border-radius: 16px;
      box-shadow: 0 6px 20px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;
    }
    .meta-box {
      margin-top: 24px; background: #f8fafc; border: 1px solid #e2e8f0;
      border-radius: 12px; padding: 16px 20px;
    }
    .meta-row {
      display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px;
      border-bottom: 1px dashed #e2e8f0;
    }
    .meta-row:last-child { border-bottom: none; }
    .meta-label { font-weight: 600; color: #64748b; }
    .meta-val { font-weight: 700; color: #0f172a; }
    .print-notes {
      margin-top: 20px; text-align: center; font-size: 11px; color: #94a3b8; line-height: 1.5;
    }
    .actions-bar {
      margin-bottom: 20px; display: flex; gap: 12px; justify-content: center;
    }
    .print-btn {
      background: ${accent}; color: #ffffff; border: none; padding: 12px 24px;
      border-radius: 10px; font-weight: 700; font-size: 14px; cursor: pointer;
      box-shadow: 0 4px 12px ${accent}40;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .page-container { box-shadow: none; padding: 0; }
      .actions-bar { display: none !important; }
      .card-image { box-shadow: none; border: 1px solid #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="actions-bar">
    <button class="print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
  </div>
  <div class="page-container">
    <div class="header-banner">
      <div class="inst-name">${collegeName}</div>
      <div class="doc-title">OFFICIAL DIGITAL IDENTITY CARD</div>
    </div>
    <div class="cards-wrapper">
      <div class="card-box">
        <div class="card-side-label">Front Side</div>
        <img class="card-image" src="data:image/png;base64,${frontBase64}" alt="Front Card" />
      </div>
      <div class="card-box">
        <div class="card-side-label">Back Side</div>
        <img class="card-image" src="data:image/png;base64,${backBase64}" alt="Back Card" />
      </div>
    </div>
    <div class="meta-box">
      <div class="meta-row">
        <span class="meta-label">Card Holder</span>
        <span class="meta-val">${(user?.name || '—').toUpperCase()}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">ID Number</span>
        <span class="meta-val">${displayId}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Role</span>
        <span class="meta-val">${roleTheme.label}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Generated On</span>
        <span class="meta-val">${dateStr}</span>
      </div>
    </div>
    <div class="print-notes">
      Official verification document generated by Vishva Campus ERP.<br/>
      Can be printed on standard PVC card printer or A4 paper stock.
    </div>
  </div>
</body>
</html>`;

      const dir = getDownloadDir();
      const safeId = displayId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `ID_Card_${safeId}_Printable_${Date.now()}.html`;
      const filePath = `${dir}/${fileName}`;

      await RNFS.writeFile(filePath, html, 'utf8');
      if (Platform.OS === 'android' && RNFS.scanFile) {
        await RNFS.scanFile(filePath);
      }

      setShowDownloadModal(false);
      Alert.alert(
        'Printable Card Saved',
        `Document saved to Downloads:\n\n${fileName}\n\nOpen it to print or save as PDF.`,
        [
          { text: 'OK' },
          {
            text: 'Open Document',
            onPress: () => {
              const fileUrl = Platform.OS === 'android' ? `file://${filePath}` : filePath;
              Linking.openURL(fileUrl).catch(() => {
                Alert.alert('Notice', `File saved at:\n${filePath}`);
              });
            },
          },
        ],
      );
    } catch (err: any) {
      console.error('Download printable card error:', err);
      Alert.alert('Export Error', err?.message || 'Failed to generate printable ID document.');
    } finally {
      setDownloading(false);
      setDownloadProgressText('');
    }
  };

  const detailItems = [
    { label: 'Full Name', value: user?.name },
    { label: 'ID Number', value: displayId },
    { label: 'Email', value: user?.email },
    { label: 'Phone', value: user?.phone },
    { label: 'Department', value: user?.department },
    { label: 'Year of Study', value: user?.year ? `Year ${user.year}` : undefined },
    { label: 'College', value: collegeName },
    { label: 'Role', value: user?.role?.replace(/_/g, ' ') },
    { label: 'CGPA', value: user?.cgpa?.toString() },
  ].filter(i => i.value);

  return (
    <ErrorBoundary>
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" />

        {/* Header */}
        <PageHeader
          title="Digital ID"
          badge={<CreditCard size={18} color={accent} />}
          rightAction={<View style={{ width: 40 }} />}
          style={{ paddingTop: 48 }}
        />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} />}
          showsVerticalScrollIndicator={false}
        >
          {/* Card with flip */}
          <FlipCard {...{
              backInterpolate, backOpacity, cardBackRef, cardFrontRef, flipCard,
              frontInterpolate, frontOpacity, glowScale, user,
          }} />

          <Text style={styles.hintText}>
            {flipped ? '\u2190 Tap to see front' : 'Tap to see back \u2192'}
          </Text>

          {/* Action buttons */}
          <ActionButtons {...{
              accent, downloading, setShowDownloadModal, setShowVerify, shareCard,
              sharing,
          }} />

          {/* Card Details */}
          <CardDetails {...{
              accent, detailItems,
          }} />

          {/* Security Features */}
          <SecurityFeatures {...{
              accent,
          }} />
        </ScrollView>

        {/* Download Format Modal */}
        {showDownloadModal && (
          <DownloadModal {...{
              accent, downloadCardImage, downloadPrintablePDF, downloadProgressText, downloading,
              setShowDownloadModal,
          }} />
        )}

        {/* Offscreen un-animated capture targets */}
        <View style={styles.offscreenCapture} pointerEvents="none" collapsable={false}>
          <FrontCard user={user} cardRef={staticFrontRef} hideHolo />
          <View style={{ height: 20 }} />
          <BackCard user={user} cardRef={staticBackRef} />
        </View>

        {/* Verify Modal */}
        {showVerify && (
          <VerifyModal {...{
              accent, collegeName, displayId, setShowVerify, user,
          }} />
        )}
      </View>
    </ErrorBoundary>
  );
}

// ─── Styles ──────────────────────────────────────
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.surface },
  scrollContent: { padding: theme.screen.pad(20), paddingBottom: 40 },
  hintText: { color: theme.colors.muted, fontSize: 11, textAlign: 'center', marginTop: 14, marginBottom: 8, letterSpacing: 0.5 },
  offscreenCapture: {
    position: 'absolute',
    left: -9999,
    top: 0,
    width: CARD_WIDTH,
    opacity: 1,
  }
});
