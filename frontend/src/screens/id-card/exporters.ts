// FUNC-010 (Phase 6.3) — image export/share flows for the Digital ID card.
//
// Extracted from `app/id-card.tsx` so the route file stays a render component
// (474 -> <400 LOC, the FUNC-010 size goal). The printable-HTML builder stays
// in the route file on purpose: its print-CSS hex template is counted by the
// `theme-tokens` hex allowlist, which is scoped to `frontend/app/**`.
//
// Every value rendered by these flows comes from the signed-in auth record
// (`useAuth().user`, hydrated from `GET /auth/me` -> `serializeUserWithCollege`),
// passed in by the screen — nothing here invents data.
import { Alert, Linking, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from '@/src/native/sharing';

type CardRef = { current: any };

export type CardCaptureRefs = {
  cardFrontRef: CardRef;
  cardBackRef: CardRef;
  staticFrontRef: CardRef;
  staticBackRef: CardRef;
};

export const getDownloadDir = (): string => {
  if (Platform.OS === 'android') {
    return RNFS.DownloadDirectoryPath || RNFS.ExternalDirectoryPath || RNFS.DocumentDirectoryPath;
  }
  return RNFS.DocumentDirectoryPath;
};

// Share visible card side cleanly
export async function shareCardSide(opts: {
  flipped: boolean;
  refs: CardCaptureRefs;
  setSharing: (v: boolean) => void;
}): Promise<void> {
  const { flipped, refs, setSharing } = opts;
  try {
    setSharing(true);
    const targetRef = flipped
      ? (refs.staticBackRef.current ? refs.staticBackRef : refs.cardBackRef)
      : (refs.staticFrontRef.current ? refs.staticFrontRef : refs.cardFrontRef);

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
}

// Download high-resolution PNG of front or back
export async function downloadCardImageToDisk(opts: {
  side: 'front' | 'back';
  displayId: string;
  refs: CardCaptureRefs;
  setDownloading: (v: boolean) => void;
  setDownloadProgressText: (v: string) => void;
  closeDownloadModal: () => void;
}): Promise<void> {
  const { side, displayId, refs, setDownloading, setDownloadProgressText, closeDownloadModal } = opts;
  try {
    setDownloading(true);
    setDownloadProgressText(`Exporting ${side === 'front' ? 'Front' : 'Back'} Card...`);

    const targetRef = side === 'front'
      ? (refs.staticFrontRef.current ? refs.staticFrontRef : refs.cardFrontRef)
      : (refs.staticBackRef.current ? refs.staticBackRef : refs.cardBackRef);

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

    closeDownloadModal();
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
}
