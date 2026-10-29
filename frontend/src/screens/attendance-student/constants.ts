import { QrCode, MapPin, ScanFace, Radar } from 'lucide-react-native';
import { theme } from '@/src/theme';

export const { width: SCREEN_WIDTH } = theme.screen;

export const METHOD_META: Record<string, { label: string; icon: any; cta: string; color: string }> = {
  qr: { label: 'QR Code', icon: QrCode, cta: 'Scan QR', color: theme.colors.brandPrimary },
  gps: { label: 'GPS', icon: MapPin, cta: 'Check in with GPS', color: theme.colors.success },
  face: { label: 'Face ID', icon: ScanFace, cta: 'Selfie Check-In', color: theme.colors.violet500 },
  auto: { label: 'Auto', icon: Radar, cta: 'Arm Auto Check-In', color: theme.colors.warning },
};

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
