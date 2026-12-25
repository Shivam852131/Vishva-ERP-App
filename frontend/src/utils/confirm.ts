// src/utils/confirm.ts — UI-012 (Phase 4.2): one shared confirmation for every
// destructive action.
//
// Before this helper existed the app had three hand-rolled confirmation styles:
// ~14 `Alert.alert` cancel/destructive pairs with varying button labels
// ('Cancel'/'Keep'/'Keep Pass' + 'Delete'/'Remove'/'Vacate') and 8 inline
// "tap again to confirm" flows. This helper standardises the alert style onto
// `Cancel` + a destructive-labelled confirm button; the tap-again flows stay
// (they are deliberate inline UX with no modal) and are covered by the same
// gate: `frontend/tests/confirm-destructive.test.ts` asserts every press-bound
// destructive action is confirmed by one of the two styles.
//
// Usage:
//   confirmDestructive({
//     title: 'Delete book',
//     message: `"${book.title}" will be removed from the catalog.`,
//     onConfirm: () => deleteBook(book.id),
//   });
import { Alert, type AlertButton } from 'react-native';

export interface DestructiveConfirmOptions {
  /** Short question, e.g. `Delete book`. */
  title: string;
  /** Optional detail — name the item so the user knows what they lose. */
  message?: string;
  /** Confirm button label. Defaults to `Delete`. */
  confirmLabel?: string;
  /** Cancel button label. Defaults to `Cancel`. */
  cancelLabel?: string;
  /** Runs when the user confirms. Rejections are swallowed on purpose: error
   *  reporting belongs to the caller (Alert toast / error state), matching the
   *  pre-existing per-screen behaviour. */
  onConfirm: () => void | Promise<void>;
}

export function confirmDestructive({
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
}: DestructiveConfirmOptions): void {
  const buttons: AlertButton[] = [
    { text: cancelLabel, style: 'cancel' },
    {
      text: confirmLabel,
      style: 'destructive',
      onPress: () => {
        void Promise.resolve(onConfirm()).catch(() => {});
      },
    },
  ];
  Alert.alert(title, message, buttons);
}
